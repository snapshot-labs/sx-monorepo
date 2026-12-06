export async function registerAgentTools() {
  // The bridge loads only where a browser agent can use it, and only once the
  // browser is idle: with the origin trial that's every Chrome visitor, and it
  // must not slow the first page
  const { modelContext } = document as {
    modelContext?: { registerTool?: unknown };
  };
  if (typeof modelContext?.registerTool !== 'function') return;
  await new Promise(resolve =>
    typeof requestIdleCallback === 'function'
      ? requestIdleCallback(resolve, { timeout: 5000 })
      : setTimeout(resolve)
  );
  const { createAgent, registerTools } = await import('@ui-sdk/vue/agent');

  // No confirmation UI yet, so a step on a data-agent-confirm control is
  // refused and the person does it
  registerTools(createAgent(), { allow: step => !step.confirm });
}
