import type { MeetingRecord, TaskRecord } from "@/types/meetflow";
import { computeTaskFingerprint } from "@/lib/dedup";
import { getTodayDateString } from "@/lib/rollover";

export interface SampleTranscriptPreset {
  id: string;
  label: string;
  meetingTitle: string;
  participants: string[];
  defaultUserIdentity: string;
  transcript: string;
}

function offsetDate(baseDate: Date, deltaDays: number): string {
  const copy = new Date(baseDate);
  copy.setDate(copy.getDate() + deltaDays);
  return getTodayDateString(copy);
}

export function getSampleTranscripts(referenceDate: Date = new Date()): SampleTranscriptPreset[] {
  const inTwoDays = offsetDate(referenceDate, 2);
  const inFourDays = offsetDate(referenceDate, 4);
  const inFiveDays = offsetDate(referenceDate, 5);

  return [
    {
      id: "sprint-checkout",
      label: "Checkout Latency & Q1 Launch Sync",
      meetingTitle: "Checkout Latency & Q1 Launch Sync",
      participants: ["Harsh", "Priya", "Marcus", "Elena"],
      defaultUserIdentity: "Harsh",
      transcript: `Harsh: Thanks everyone for jumping in. Main goal today is closing the checkout latency spike before our Q1 enterprise rollout.
Priya: I profiled the payment intent API yesterday. The Redis connection pool is saturating around 400 concurrent sessions, which adds nearly 1.8 seconds at p95.
Marcus: That matches what we saw in Datadog. We are currently blocked on staging load-test credentials from Security — I filed ticket SEC-412 three days ago and haven't heard back.
Harsh: Got it. I'll escalate SEC-412 with the Security lead today and share the staging credentials in Slack by ${inTwoDays}.
Elena: Once we have staging credentials, we also need to decide whether to roll out the new Stripe webhook retry queue behind a feature flag or enable it globally.
Priya: Definitely behind a feature flag first. Let's agree to ship the webhook retry queue behind the checkout_retry_v2 flag for 10% of traffic initially.
Harsh: Agreed — feature flag at 10% rollout first. Marcus, can you add the connection pool metrics dashboard and alert thresholds before ${inFourDays}?
Marcus: Yes, I will set up the Redis pool saturation dashboard and PagerDuty alert by ${inFourDays}.
Priya: I'll refactor the Redis client pooling config and open the PR by ${inTwoDays}. Also, Harsh, could you review my PR and run the regression checklist before we deploy?
Harsh: Sure, I will review Priya's Redis pooling PR and complete the checkout regression checklist by ${inFourDays}.
Elena: One open question — do we have sign-off from Legal on the updated invoice retry email wording for EU customers?
Harsh: Not yet, nobody has confirmed with Legal. Maybe someone should draft a short summary for Legal once the retry timing is finalized.
Elena: Also, we should probably schedule a quick post-launch war room check-in next week, though we didn't lock a time yet.
Marcus: One more risk: our legacy webhook secret expires in 9 days, and we haven't verified zero-downtime key rotation in production.
Priya: Good catch. Let's keep that tracked as a blocker until we test dual-key verification.`,
    },
    {
      id: "customer-onboarding",
      label: "Enterprise Onboarding Discovery",
      meetingTitle: "Acme Corp Enterprise Onboarding Discovery",
      participants: ["Harsh", "Dana", "Kenji"],
      defaultUserIdentity: "Harsh",
      transcript: `Dana: Thanks for walking us through MeetFlow's SSO setup. Acme Corp has 1,200 seats across North America and EMEA.
Harsh: Happy to help. We support SAML 2.0 via Okta and Azure AD out of the box.
Kenji: Our main blocker right now is SCIM group provisioning — our IT policy requires automated deprovisioning within 15 minutes of offboarding.
Harsh: Understood. I'll send over our SCIM 2.0 integration spec and Okta setup guide to Kenji by ${inTwoDays}.
Dana: We decided to start with a 50-user pilot in the Product Engineering org rather than a full company rollout.
Kenji: I will configure the Okta sandbox application and share our IdP metadata XML by ${inFiveDays}.
Harsh: Perfect. I will also prepare the pilot kickoff deck and security questionnaire responses by ${inFourDays}.
Dana: Question for your team: can audit logs be exported directly to our Splunk HEC endpoint, or only downloaded as CSV?
Harsh: Let me double-check with our platform team on native Splunk streaming and follow up — I don't want to overpromise before confirming.
Kenji: It might also help to set up a shared Slack Connect channel for pilot support once IT approves it.`,
    },
    {
      id: "design-review",
      label: "Mobile App Redesign Critique",
      meetingTitle: "Mobile App Redesign Critique",
      participants: ["Harsh", "Sofia", "Devon"],
      defaultUserIdentity: "Harsh",
      transcript: `Sofia: Let's review the updated navigation bar and task capture flow for mobile.
Devon: The bottom sheet for voice transcript import looks super clean, but the contrast on the overdue badge fails WCAG AA on light mode.
Sofia: Good catch. I will update the overdue badge color tokens and publish the revised Figma library by ${inTwoDays}.
Harsh: We agreed to drop the floating action button in favor of a dedicated center Capture tab so users always have one-tap access.
Devon: I'm blocked on implementing the offline audio queue because the iOS background upload entitlement hasn't been approved in Apple Developer Portal yet.
Harsh: I will follow up on the Apple Developer Portal entitlement approval and update the iOS release checklist by ${inTwoDays}.
Devon: Should we support landscape mode on tablets in v1 or defer tablet layout optimization to v1.1?
Sofia: Still unresolved — we need usage analytics on tablet sessions before deciding.
Harsh: Maybe we should run a 5-user usability test on the new Capture tab before freezing the sprint scope.`,
    },
  ];
}

export function createInitialSeedData(referenceDate: Date = new Date()): {
  meetings: MeetingRecord[];
  tasks: TaskRecord[];
} {
  const today = getTodayDateString(referenceDate);
  const yesterday = offsetDate(referenceDate, -1);
  const twoDaysAgo = offsetDate(referenceDate, -2);
  const threeDaysAgo = offsetDate(referenceDate, -3);
  const inThreeDays = offsetDate(referenceDate, 3);
  const nowIso = referenceDate.toISOString();

  const meetingId = "seed-meeting-q4-readiness";
  const meetingTitle = "Q4 Release Readiness & Reliability Review";

  const seedMeeting: MeetingRecord = {
    id: meetingId,
    title: meetingTitle,
    meetingDate: threeDaysAgo,
    participants: ["Harsh", "Ananya", "Liam", "Nadia"],
    userIdentity: "Harsh",
    transcript: `Harsh: Welcome everyone to the Q4 Release Readiness review. Let's walk through deployment blockers and final sign-offs.
Ananya: Core API latency is green, but the billing export job timed out twice on staging with 50k rows.
Liam: We decided to switch the billing export to cursor-based pagination before going live.
Harsh: I will patch the billing export pagination query and add an integration test by ${twoDaysAgo}.
Nadia: I'll update the customer release notes and share the changelog draft by ${yesterday}.
Harsh: I also need to finalize the production rollback runbook and verify database snapshots.
Ananya: I will benchmark the read-replica failover time and post the numbers by ${inThreeDays}.
Liam: We're blocked on getting final sign-off for the EU data residency banner from Legal.
Nadia: Should we enable real-time Slack digest notifications for all workspaces on day one, or opt-in only?`,
    modelUsed: "gemini-4-hydrogen (seed sample)",
    isMock: true,
    createdAt: new Date(referenceDate.getTime() - 3 * 86400000).toISOString(),
    analysis: {
      executiveSummary:
        "The team reviewed Q4 release readiness and identified a staging timeout in the billing export job for large datasets. They decided to migrate the export to cursor-based pagination, assigned engineering and documentation owners, and flagged an external Legal sign-off blocker for the EU data residency banner.",
      followUpReport: `## Meeting Follow-Up: ${meetingTitle}\n\n**Executive Summary**\nCore API latency is healthy, but billing export timeouts on 50k-row datasets require cursor-based pagination before release.\n\n**Key Decisions**\n- Switch billing export job to cursor-based pagination prior to launch.\n\n**Action Items**\n- **Harsh**: Patch billing export pagination query & add integration test (Due: ${twoDaysAgo})\n- **Harsh**: Finalize production rollback runbook and verify DB snapshots\n- **Nadia**: Update customer release notes & changelog draft (Due: ${yesterday})\n- **Ananya**: Benchmark read-replica failover time (Due: ${inThreeDays})\n\n**Blockers**\n- Pending Legal sign-off on EU data residency banner.\n\n**Unresolved Questions**\n- Should real-time Slack digest notifications be opt-in or enabled by default on day one?`,
      discussionPoints: [
        {
          topic: "Billing Export Staging Timeout",
          summary:
            "Staging tests showed the billing export timing out at 50k rows; the team aligned on replacing offset pagination with cursor-based pagination.",
          keyTakeaways: [
            "Core API latency is green",
            "50k-row export jobs hit timeout limits on staging",
            "Cursor-based pagination selected as the fix",
          ],
          speakers: ["Ananya", "Liam", "Harsh"],
        },
        {
          topic: "Release Communications & Compliance",
          summary:
            "Reviewed release note status, rollback readiness, and pending Legal review for EU data residency messaging.",
          keyTakeaways: [
            "Release notes draft owned by Nadia",
            "EU data residency banner awaits Legal approval",
          ],
          speakers: ["Nadia", "Liam", "Harsh"],
        },
      ],
      decisions: [
        {
          decision:
            "Switch the billing export job to cursor-based pagination before launch",
          rationale:
            "Prevents timeouts observed on staging with 50k-row exports.",
          ownerIfMentioned: "Harsh",
          supportingContext:
            "Liam: We decided to switch the billing export to cursor-based pagination before going live.",
        },
      ],
      blockers: [
        {
          title: "Legal sign-off pending for EU data residency banner",
          description:
            "Final legal approval is required before shipping the EU residency banner copy.",
          impact: "high",
          ownerIfMentioned: "Liam",
          supportingContext:
            "Liam: We're blocked on getting final sign-off for the EU data residency banner from Legal.",
        },
      ],
      myActionItems: [
        {
          title: "Patch billing export pagination query and add integration test",
          description:
            "Migrate the billing export job from offset to cursor-based pagination and cover 50k-row batching with an integration test.",
          assignedPerson: "Harsh",
          assignmentType: "explicit",
          assignmentConfidence: "high",
          involvedPeople: [],
          priority: "urgent",
          explicitDeadline: twoDaysAgo,
          explicitDeadlineRaw: `by ${twoDaysAgo}`,
          sourceMeeting: meetingTitle,
          supportingContext: `Harsh: I will patch the billing export pagination query and add an integration test by ${twoDaysAgo}.`,
          status: "in_progress",
        },
        {
          title: "Finalize production rollback runbook and verify DB snapshots",
          description:
            "Complete the rollback playbook and confirm automated database snapshot restoration before Q4 launch.",
          assignedPerson: "Harsh",
          assignmentType: "explicit",
          assignmentConfidence: "high",
          involvedPeople: [],
          priority: "high",
          explicitDeadline: null,
          explicitDeadlineRaw: null,
          sourceMeeting: meetingTitle,
          supportingContext:
            "Harsh: I also need to finalize the production rollback runbook and verify database snapshots.",
          status: "pending",
        },
      ],
      otherActionItems: [
        {
          title: "Update customer release notes and share changelog draft",
          description:
            "Draft Q4 customer-facing release notes and circulate the changelog for review.",
          assignedPerson: "Nadia",
          assignmentType: "explicit",
          assignmentConfidence: "high",
          involvedPeople: [],
          priority: "medium",
          explicitDeadline: yesterday,
          explicitDeadlineRaw: `by ${yesterday}`,
          sourceMeeting: meetingTitle,
          supportingContext: `Nadia: I'll update the customer release notes and share the changelog draft by ${yesterday}.`,
          status: "completed",
        },
        {
          title: "Benchmark read-replica failover time",
          description:
            "Measure read-replica failover duration under staging load and publish benchmark metrics.",
          assignedPerson: "Ananya",
          assignmentType: "explicit",
          assignmentConfidence: "high",
          involvedPeople: [],
          priority: "medium",
          explicitDeadline: inThreeDays,
          explicitDeadlineRaw: `by ${inThreeDays}`,
          sourceMeeting: meetingTitle,
          supportingContext: `Ananya: I will benchmark the read-replica failover time and post the numbers by ${inThreeDays}.`,
          status: "pending",
        },
      ],
      suggestedActions: [
        {
          title: "Confirm Slack digest rollout default with Product",
          description:
            "Align on whether real-time Slack digest notifications launch opt-in or enabled by default.",
          assignedPerson: null,
          assignmentType: "unclear",
          assignmentConfidence: "low",
          involvedPeople: ["Nadia"],
          priority: "low",
          explicitDeadline: null,
          explicitDeadlineRaw: null,
          sourceMeeting: meetingTitle,
          supportingContext:
            "Nadia: Should we enable real-time Slack digest notifications for all workspaces on day one, or opt-in only?",
          status: "pending",
          reasonForSuggestion:
            "Raised as an open product question with no explicitly assigned owner.",
        },
      ],
      unresolvedQuestions: [
        {
          question:
            "Should real-time Slack digest notifications be opt-in only or enabled for all workspaces on day one?",
          context: "Needs Product decision prior to release configuration freeze.",
          raisedByIfMentioned: "Nadia",
        },
      ],
    },
  };

  const seedTasks: TaskRecord[] = [
    {
      id: "seed-task-billing-pagination",
      title: "Patch billing export pagination query and add integration test",
      description:
        "Migrate the billing export job from offset to cursor-based pagination and cover 50k-row batching with an integration test.",
      assignedPerson: "Harsh",
      assignmentType: "explicit",
      involvedPeople: [],
      category: "mine",
      assignmentConfidence: "high",
      priority: "urgent",
      explicitDeadline: twoDaysAgo,
      explicitDeadlineRaw: `by ${twoDaysAgo}`,
      scheduledDate: today,
      sourceMeetingId: meetingId,
      sourceMeeting: meetingTitle,
      supportingContext: `Harsh: I will patch the billing export pagination query and add an integration test by ${twoDaysAgo}.`,
      status: "in_progress",
      carryForwardCount: 2,
      rolloverHistory: [
        {
          fromDate: twoDaysAgo,
          toDate: yesterday,
          rolledAt: new Date(referenceDate.getTime() - 86400000).toISOString(),
        },
        {
          fromDate: yesterday,
          toDate: today,
          rolledAt: nowIso,
        },
      ],
      confirmed: true,
      fingerprint: computeTaskFingerprint(
        "Patch billing export pagination query and add integration test",
        "Harsh"
      ),
      createdAt: seedMeeting.createdAt,
      updatedAt: nowIso,
      completedAt: null,
    },
    {
      id: "seed-task-rollback-runbook",
      title: "Finalize production rollback runbook and verify DB snapshots",
      description:
        "Complete the rollback playbook and confirm automated database snapshot restoration before Q4 launch.",
      assignedPerson: "Harsh",
      assignmentType: "explicit",
      involvedPeople: [],
      category: "mine",
      assignmentConfidence: "high",
      priority: "high",
      explicitDeadline: null,
      explicitDeadlineRaw: null,
      // Intentionally scheduled for yesterday so the user can see/trigger daily rollover immediately!
      scheduledDate: yesterday,
      sourceMeetingId: meetingId,
      sourceMeeting: meetingTitle,
      supportingContext:
        "Harsh: I also need to finalize the production rollback runbook and verify database snapshots.",
      status: "pending",
      carryForwardCount: 1,
      rolloverHistory: [
        {
          fromDate: twoDaysAgo,
          toDate: yesterday,
          rolledAt: new Date(referenceDate.getTime() - 86400000).toISOString(),
        },
      ],
      confirmed: true,
      fingerprint: computeTaskFingerprint(
        "Finalize production rollback runbook and verify DB snapshots",
        "Harsh"
      ),
      createdAt: seedMeeting.createdAt,
      updatedAt: nowIso,
      completedAt: null,
    },
    {
      id: "seed-task-release-notes",
      title: "Update customer release notes and share changelog draft",
      description:
        "Draft Q4 customer-facing release notes and circulate the changelog for review.",
      assignedPerson: "Nadia",
      assignmentType: "explicit",
      involvedPeople: [],
      category: "other",
      assignmentConfidence: "high",
      priority: "medium",
      explicitDeadline: yesterday,
      explicitDeadlineRaw: `by ${yesterday}`,
      scheduledDate: yesterday,
      sourceMeetingId: meetingId,
      sourceMeeting: meetingTitle,
      supportingContext: `Nadia: I'll update the customer release notes and share the changelog draft by ${yesterday}.`,
      status: "completed",
      carryForwardCount: 0,
      rolloverHistory: [],
      confirmed: true,
      fingerprint: computeTaskFingerprint(
        "Update customer release notes and share changelog draft",
        "Nadia"
      ),
      createdAt: seedMeeting.createdAt,
      updatedAt: new Date(referenceDate.getTime() - 43200000).toISOString(),
      completedAt: new Date(referenceDate.getTime() - 43200000).toISOString(),
    },
    {
      id: "seed-task-failover-benchmark",
      title: "Benchmark read-replica failover time",
      description:
        "Measure read-replica failover duration under staging load and publish benchmark metrics.",
      assignedPerson: "Ananya",
      assignmentType: "explicit",
      involvedPeople: [],
      category: "other",
      assignmentConfidence: "high",
      priority: "medium",
      explicitDeadline: inThreeDays,
      explicitDeadlineRaw: `by ${inThreeDays}`,
      scheduledDate: today,
      sourceMeetingId: meetingId,
      sourceMeeting: meetingTitle,
      supportingContext: `Ananya: I will benchmark the read-replica failover time and post the numbers by ${inThreeDays}.`,
      status: "pending",
      carryForwardCount: 0,
      rolloverHistory: [],
      confirmed: true,
      fingerprint: computeTaskFingerprint(
        "Benchmark read-replica failover time",
        "Ananya"
      ),
      createdAt: seedMeeting.createdAt,
      updatedAt: nowIso,
      completedAt: null,
    },
  ];

  return { meetings: [seedMeeting], tasks: seedTasks };
}
