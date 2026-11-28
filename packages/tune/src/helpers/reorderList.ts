import { createChange, createReorder, definePrimitive } from '@ui-sdk/core';
import type { ChangeDetails, ReorderDraft, ReorderReason } from '@ui-sdk/core';

type ReorderListOptions = {
  value?: string[];
  /** A selector for the part of an item that drags it, else the whole item */
  handle?: string;
  /** How long a touch holds still before it drags, so a swipe still scrolls */
  touchDelay?: number;
  /** Not reorderable, like a list whose handles are hidden */
  disabled?: boolean;
  /** An item's name when its text isn't, like an input's value */
  label?: (key: string) => string | undefined;
  onValueChange?: (
    value: string[],
    details: ChangeDetails<ReorderReason>
  ) => void;
};

// How far a touch can move while it holds, like SortableJS's touchStartThreshold
const TOUCH_SLOP = 35;

/** A list whose items move with a pointer drag or with the keyboard */
export const reorderList = definePrimitive({
  name: 'reorder-list',
  options: {
    value: 'list',
    handle: 'string',
    touchDelay: 'number',
    disabled: 'boolean',
    // A function that returns a name: callbacks become Vue events
    label: 'value',
    onValueChange: 'callback'
  },
  controlled: ['value'],
  state: (options: ReorderListOptions) => ({
    value: options.value ?? [],
    disabled: !!options.disabled,
    draft: null as ReorderDraft | null
  }),
  sync: options => ({
    disabled: !!options.disabled,
    ...(options.value === undefined ? {} : { value: options.value })
  }),
  api: context => {
    const change = createChange(context);
    const reorder = createReorder(context, {
      slot: 'item',
      key: 'value',
      draft: 'draft',
      preview: true,
      label: key => context.options().label?.(key),
      set: (value, details) => change('value', value, details)
    });
    const nameOf = (key: string) => context.options().label?.(key) ?? key;
    const inHandle = (event: Event) => {
      const { handle } = context.options();
      return (
        !!handle &&
        event.target instanceof Element &&
        !!event.target.closest(handle)
      );
    };

    // A touch that holds, then drags: ends with the list, or the next touch
    let endHold: (() => void) | undefined;
    context.onDestroy(() => endHold?.());

    function holdThenDrag(event: PointerEvent, key: string, delay: number) {
      endHold?.();
      const doc = (event.target as Element).ownerDocument;
      const moved = (e: PointerEvent) =>
        Math.hypot(e.clientX - event.clientX, e.clientY - event.clientY) >
          TOUCH_SLOP && stop();
      const stop = () => {
        clearTimeout(timer);
        doc.removeEventListener('pointermove', moved);
        doc.removeEventListener('pointerup', stop);
        doc.removeEventListener('pointercancel', stop);
      };
      // Once dragging, the touch moves the item instead of the page
      const block = (e: TouchEvent) => e.cancelable && e.preventDefault();
      const unblock = () => {
        doc.removeEventListener('touchmove', block);
        doc.removeEventListener('touchend', unblock);
        doc.removeEventListener('touchcancel', unblock);
      };
      const timer = setTimeout(() => {
        stop();
        doc.addEventListener('touchmove', block, { passive: false });
        doc.addEventListener('touchend', unblock);
        doc.addEventListener('touchcancel', unblock);
        endHold = unblock;
        reorder.pointerdown(event, key);
      }, delay);
      endHold = stop;
      doc.addEventListener('pointermove', moved);
      doc.addEventListener('pointerup', stop);
      doc.addEventListener('pointercancel', stop);
    }

    const dragsFrom = (event: Event) =>
      !context.options().disabled &&
      (!context.options().handle || inHandle(event));

    return {
      reorder,
      // A link or an image would start the browser's own drag instead
      dragstart(event: DragEvent) {
        if (dragsFrom(event)) event.preventDefault();
      },
      pointerdown(event: PointerEvent, key: string) {
        const { touchDelay } = context.options();
        if (!dragsFrom(event)) return;
        if (event.pointerType === 'touch' && touchDelay) {
          holdThenDrag(event, key, touchDelay);
        } else {
          reorder.pointerdown(event, key);
        }
      },
      // Without a handle, keys stay the item's own, like Enter on a link
      keydown(event: KeyboardEvent, key: string) {
        if (dragsFrom(event) && inHandle(event)) reorder.keydown(event, key);
      },
      // For agents, which can't drag: the bridge doesn't check the arguments,
      // and an item without text on the page comes by its label
      move(item: string, index: number) {
        const { value, disabled } = context.store.get();
        if (disabled) throw new Error("This list can't be reordered.");
        const keys = value.includes(item)
          ? [item]
          : value.filter(key => nameOf(key) === item);
        if (keys.length !== 1) {
          throw new Error(
            keys.length
              ? `"${item}" names ${keys.length} items. Use a key: ${keys.join(', ')}.`
              : `No item "${item}". Items: ${value.map(nameOf).join(', ')}.`
          );
        }
        if (!Number.isInteger(index) || index < 0 || index >= value.length) {
          throw new Error(
            `No position ${index}, use 0 to ${value.length - 1}.`
          );
        }
        return reorder.move(keys[0]!, index);
      }
    };
  },
  slots: slot => ({
    root: slot<object, { order: string[]; moving: boolean }>({
      state: (state, { api }) => ({
        order: api.reorder.order(state),
        moving: !!state.draft
      })
    }),
    item: slot<{ value: string }>({
      props: { value: 'string' },
      on: {
        dragstart: (event, { api }) => api.dragstart(event),
        pointerdown: (event, { api, key }) => api.pointerdown(event, key),
        keydown: (event, { api, key }) => api.keydown(event, key)
      },
      bind: (el, part) => part.api.reorder.bind(el, part)
    })
  }),
  // No items as data: the snapshot lists the rendered ones, by their text
  agent: { actions: ['move'], items: () => [], shown: state => !state.disabled }
});
