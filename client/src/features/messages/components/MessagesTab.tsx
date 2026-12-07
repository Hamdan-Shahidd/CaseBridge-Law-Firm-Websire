import type { CaseDetail } from '@casebridge/shared';
import { Thread } from './Thread';

export function MessagesTab({ record }: { record: CaseDetail }) {
  return (
    <div className="max-w-prose">
      <Thread caseId={record.id} viewer="firm" readOnly={!record.isActive} />
    </div>
  );
}
