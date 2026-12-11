// These states only identify candidates for a backend-validated, one-shot grant.
// They never enable a binding for generic execution.
export const mcpExecutionApprovalBindingStates = [
  { isEnabled: true, mode: 'enabled_placeholder' },
  { isEnabled: false, mode: 'disabled', requiresApprovalOverride: true },
];

export function isMcpExecutionApprovalBinding(binding: {
  isEnabled: boolean;
  mode: string;
  requiresApprovalOverride: boolean | null;
  mcpToolId: string | null;
}, toolId: string) {
  return binding.mcpToolId === toolId && mcpExecutionApprovalBindingStates.some((state) => (
    binding.isEnabled === state.isEnabled
    && binding.mode === state.mode
    && (state.requiresApprovalOverride === undefined || binding.requiresApprovalOverride === true)
  ));
}
