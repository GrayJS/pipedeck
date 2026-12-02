import { getCurrentOperator, isGitLabOAuthConfigured } from "@/lib/auth/oauth";
import { getConfig } from "@/lib/config";
import { OperationsBoard } from "@/components/operations-board";
import { isActionTargetAllowed, listUserActionAudit } from "@/lib/services/actions";
import { listOverviewProjects } from "@/lib/services/dashboard";

export const dynamic = "force-dynamic";

export default async function OperationsPage() {
  const config = getConfig();
  const operator = await getCurrentOperator();
  const oauthEnabled = isGitLabOAuthConfigured();
  const initialAudit = listUserActionAudit(operator.userId ?? undefined);
  const overview = listOverviewProjects({ includeAll: true });

  const allowedProjects =
    config.DEMO_MODE || config.GITLAB_ACTION_TARGETS === null
      ? overview.items
      : overview.items.filter((p) =>
          (["create", "retry", "cancel", "play"] as const).some((act) =>
            isActionTargetAllowed({
              projectId: p.projectId,
              projectPath: p.pathWithNamespace,
              ref: p.ref || "main",
              action: act,
            }),
          ),
        );

  let readOnlyReason: string | null = null;
  if (!config.DEMO_MODE) {
    if (config.GITLAB_ACTION_TARGETS !== null && config.GITLAB_ACTION_TARGETS.length === 0) {
      readOnlyReason =
        "当前处于只读模式（GITLAB_ACTION_TARGETS=[]）：已禁止在看板内发起流水线写操作，请前往 GitLab 操作。";
    } else if (oauthEnabled && operator.source !== "oauth") {
      readOnlyReason =
        "当前未登录个人 GitLab 账号：请先点击右上角「GitLab 登录」授权后再执行操作。";
    } else if (!oauthEnabled && config.GITLAB_ACTION_TARGETS === null) {
      readOnlyReason =
        "提示：当前未配置 GitLab OAuth 个人登录，写操作将使用服务端采集令牌（若令牌仅为 read_api 只读权限，GitLab 将拒绝写入）。";
    }
  }

  const writeDisabled =
    !config.DEMO_MODE &&
    ((config.GITLAB_ACTION_TARGETS !== null && config.GITLAB_ACTION_TARGETS.length === 0) ||
      (oauthEnabled && operator.source !== "oauth"));

  return (
    <OperationsBoard
      projects={allowedProjects}
      initialAudit={initialAudit}
      readOnlyReason={readOnlyReason}
      writeDisabled={writeDisabled}
    />
  );
}
