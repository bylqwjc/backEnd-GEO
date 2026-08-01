import type { AuditStatus, OptimizationTaskStatus } from "@prisma/client"

const runTransitions: Record<AuditStatus, readonly AuditStatus[]> = {
  DRAFT: ["QUEUED", "CANCELLED"],
  QUEUED: ["RUNNING", "WAITING_MANUAL", "CANCELLED", "FAILED"],
  RUNNING: ["WAITING_MANUAL", "ANALYZING", "PARTIAL", "FAILED", "CANCELLED"],
  WAITING_MANUAL: ["RUNNING", "ANALYZING", "PARTIAL", "COMPLETED", "CANCELLED"],
  ANALYZING: ["PARTIAL", "COMPLETED", "FAILED"],
  PARTIAL: ["RUNNING", "WAITING_MANUAL", "ANALYZING", "COMPLETED"],
  COMPLETED: [],
  FAILED: ["QUEUED"],
  CANCELLED: [],
}

const optimizationTaskTransitions: Record<
  OptimizationTaskStatus,
  readonly OptimizationTaskStatus[]
> = {
  TODO: ["IN_PROGRESS", "BLOCKED", "DISMISSED"],
  IN_PROGRESS: ["BLOCKED", "READY_TO_VERIFY", "DISMISSED"],
  BLOCKED: ["IN_PROGRESS", "DISMISSED"],
  READY_TO_VERIFY: ["VERIFIED", "REJECTED"],
  VERIFIED: [],
  REJECTED: ["IN_PROGRESS", "READY_TO_VERIFY", "DISMISSED"],
  DISMISSED: ["TODO"],
}

export function canTransitionRun(from: AuditStatus, to: AuditStatus) {
  return runTransitions[from].includes(to)
}

export function canTransitionOptimizationTask(
  from: OptimizationTaskStatus,
  to: OptimizationTaskStatus,
) {
  return optimizationTaskTransitions[from].includes(to)
}
