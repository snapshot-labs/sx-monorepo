export async function registerAgentTools() {
  // The bridge loads only where a browser agent can use it, and only once the
  // browser is idle: with the origin trial that's every Chrome visitor, and it
  // must not slow the first page
  if (!('modelContext' in document)) return;
  await new Promise(resolve => requestIdleCallback(resolve, { timeout: 5000 }));
  const { createAgent, registerTools } = await import('@ui-sdk/vue/agent');

  // No confirmation UI yet, so a step on a data-agent-confirm control is
  // refused and the person does it
  registerTools(createAgent(), { allow: step => !step.confirm });
}
