import { Alert, AlertDescription } from '@/components/ui/alert';
import { useApiErrorMessage } from './errors';

export function ApiErrorAlert({ error }: { error: unknown }) {
  const message = useApiErrorMessage();
  if (!error) return null;
  return (
    <Alert variant="destructive" role="alert">
      <AlertDescription>{message(error)}</AlertDescription>
    </Alert>
  );
}
