export async function registerAgentTools() {
  // The bridge loads only where a browser agent can use it
  if (!('modelContext' in document)) return;
  const { createAgent, registerTools } = await import('@ui-sdk/vue/agent');

  // No confirmation UI yet, so a step on a data-agent-confirm control is
  // refused and the person does it
  registerTools(createAgent(), { allow: step => !step.confirm });
}
