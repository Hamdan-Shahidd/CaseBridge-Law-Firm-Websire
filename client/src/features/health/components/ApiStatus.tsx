import { useTranslation } from 'react-i18next';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { useHealth } from '../api/useHealth';

export function ApiStatus() {
  const { t } = useTranslation();
  const { isPending, isError, isFetching, refetch } = useHealth();

  return (
    <Card>
      <CardHeader>
        <CardTitle>
          <h2>{t('health.title')}</h2>
        </CardTitle>
      </CardHeader>
      <CardContent className="flex flex-col items-start gap-3">
        <p role="status">
          {isPending ? t('health.checking') : isError ? t('health.down') : t('health.up')}
        </p>
        {isError && (
          <Button onClick={() => void refetch()} disabled={isFetching}>
            {t('health.retry')}
          </Button>
        )}
      </CardContent>
    </Card>
  );
}
