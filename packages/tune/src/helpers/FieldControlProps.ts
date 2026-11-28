import { useFieldControl } from '@ui-sdk/vue/field';
import { defineComponent } from 'vue';

/** Hands the field's props (id, aria-describedby...) to the control in its slot */
export default defineComponent((_, { slots }) => {
  const field = useFieldControl();
  return () => slots.default?.({ control: field?.props({}) ?? {} });
});
