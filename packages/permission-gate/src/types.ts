export type PermissionBehavior = 'allow' | 'deny' | 'ask'

export interface PermissionRule {
  action: string
  pattern?: string
  behavior: PermissionBehavior
  source?: string
}

export interface PermissionCheck {
  action: string
  target: string
}

export type PermissionDecision =
  | { behavior: 'allow'; rule?: PermissionRule }
  | { behavior: 'deny'; rule?: PermissionRule; reason: string }
  | { behavior: 'ask'; rule?: PermissionRule; question: string }
  | { behavior: 'passthrough' }
