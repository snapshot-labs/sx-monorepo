export async function registerAgentTools() {
  // The bridge loads only where a browser agent can use it, and only once the
  // browser is idle: with the origin trial that's every Chrome visitor, and it
  // must not slow the first page. Read as document.modelContext, not
  // destructured: scanners like is-agentic.com search the bundle for that text
  if (
    typeof (document as { modelContext?: { registerTool?: unknown } })
      .modelContext?.registerTool !== 'function'
  ) {
    return;
  }
  await new Promise(resolve =>
    typeof requestIdleCallback === 'function'
      ? requestIdleCallback(resolve, { timeout: 5000 })
      : setTimeout(resolve)
  );
  const [{ createAgent, registerTools }, { elementOf }] = await Promise.all([
    import('@ui-sdk/vue/agent'),
    import('@ui-sdk/vue/observe')
  ]);

  // Tabs that are links only change through their navigation, which agents
  // can't select (see Tune's Tabs): refused here, before the bridge waits a
  // second per tab for a change that never comes
  const isLinkTabs = (step: { component: string; ref: string }) => {
    if (step.component !== 'tabs') return false;
    const el = elementOf(step.ref);
    return !!(el?.closest('[role=tablist]') ?? el)?.querySelector(
      'a[role=tab]'
    );
  };

  // No confirmation UI yet, so a step on a data-agent-confirm control is
  // refused and the person does it
  registerTools(createAgent(), {
    allow: step => !step.confirm && !isLinkTabs(step)
  });
}
