'use client';

import { useState, useTransition } from 'react';
import { useTranslations } from 'next-intl';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { RadioGroup, RadioGroupItem } from '@/components/ui/radio-group';
import { updateCondominiumPenaltyPolicyAction } from './actions';

interface PenaltyPolicyFormProps {
  initialGracePeriodDays: number;
  initialPenaltyType: string | null;
  initialPenaltyValue: string;
}

export function PenaltyPolicyForm({
  initialGracePeriodDays,
  initialPenaltyType,
  initialPenaltyValue,
}: PenaltyPolicyFormProps) {
  const t = useTranslations('settings');
  const [isPending, startTransition] = useTransition();
  const [gracePeriodDays, setGracePeriodDays] = useState(initialGracePeriodDays.toString());
  const [penaltyType, setPenaltyType] = useState<'PERCENTAGE' | 'FLAT'>(
    (initialPenaltyType as 'PERCENTAGE' | 'FLAT') || 'PERCENTAGE'
  );
  const [penaltyValue, setPenaltyValue] = useState(initialPenaltyValue);
  const [error, setError] = useState<string | null>(null);
  const [success, setSuccess] = useState(false);

  // Compute worked example
  const exampleFeeAmount = 450;
  const exampleDaysLate = 10;

  let computedPenalty = 0;
  const gracePeriod = Number(gracePeriodDays) || 0;
  const daysApplyingPenalty = Math.max(0, exampleDaysLate - gracePeriod);

  if (daysApplyingPenalty > 0) {
    const value = Number(penaltyValue) || 0;
    if (penaltyType === 'PERCENTAGE') {
      computedPenalty = (exampleFeeAmount * value) / 100;
    } else {
      computedPenalty = value;
    }
  }

  const handleSubmit = (e: React.FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    setError(null);
    setSuccess(false);

    const gracePeriodNum = Number(gracePeriodDays);
    const penaltyValueNum = Number(penaltyValue);

    // Client-side validation
    if (gracePeriodNum < 0 || gracePeriodNum > 90) {
      setError(t('penalty.validation.gracePeriodRange'));
      return;
    }

    if (penaltyValueNum <= 0) {
      setError(t('penalty.validation.penaltyValuePositive'));
      return;
    }

    if (penaltyType === 'PERCENTAGE' && (penaltyValueNum < 0 || penaltyValueNum > 100)) {
      setError(t('penalty.validation.percentageRange'));
      return;
    }

    startTransition(async () => {
      const result = await updateCondominiumPenaltyPolicyAction({
        gracePeriodDays: gracePeriodNum,
        penaltyType,
        penaltyValue: penaltyValueNum,
      });

      if (result.success) {
        setSuccess(true);
        setTimeout(() => setSuccess(false), 3000);
      } else {
        setError(result.error);
      }
    });
  };

  return (
    <Card>
      <CardHeader>
        <CardTitle>{t('penalty.title')}</CardTitle>
        <CardDescription>{t('penalty.description')}</CardDescription>
      </CardHeader>
      <CardContent>
        <form onSubmit={handleSubmit} className="space-y-6">
          {/* Grace Period */}
          <div className="space-y-2">
            <Label htmlFor="gracePeriodDays">{t('penalty.gracePeriodDays')}</Label>
            <Input
              id="gracePeriodDays"
              type="number"
              min="0"
              max="90"
              value={gracePeriodDays}
              onChange={(e) => setGracePeriodDays(e.target.value)}
              disabled={isPending}
              className="max-w-xs"
            />
            <p className="text-sm text-muted-foreground">{t('penalty.gracePeriodHelp')}</p>
          </div>

          {/* Penalty Type */}
          <div className="space-y-3">
            <Label>{t('penalty.penaltyType')}</Label>
            <RadioGroup value={penaltyType} onValueChange={(value) => setPenaltyType(value as 'PERCENTAGE' | 'FLAT')}>
              <div className="flex items-center space-x-2">
                <RadioGroupItem value="PERCENTAGE" id="penaltyTypePercentage" />
                <Label htmlFor="penaltyTypePercentage" className="font-normal cursor-pointer">
                  {t('penalty.typePercentage')}
                </Label>
              </div>
              <div className="flex items-center space-x-2">
                <RadioGroupItem value="FLAT" id="penaltyTypeFlat" />
                <Label htmlFor="penaltyTypeFlat" className="font-normal cursor-pointer">
                  {t('penalty.typeFlat')}
                </Label>
              </div>
            </RadioGroup>
          </div>

          {/* Penalty Value */}
          <div className="space-y-2">
            <Label htmlFor="penaltyValue">
              {t('penalty.penaltyValue')}
              {penaltyType === 'PERCENTAGE' ? ' (%)' : ' (€)'}
            </Label>
            <Input
              id="penaltyValue"
              type="number"
              step={penaltyType === 'PERCENTAGE' ? '0.01' : '0.01'}
              min="0"
              max={penaltyType === 'PERCENTAGE' ? '100' : undefined}
              value={penaltyValue}
              onChange={(e) => setPenaltyValue(e.target.value)}
              disabled={isPending}
              className="max-w-xs"
            />
          </div>

          {/* Helper Text */}
          <div className="bg-muted p-3 rounded-md">
            <p className="text-sm text-muted-foreground">{t('penalty.helperText')}</p>
          </div>

          {/* Worked Example */}
          <div className="bg-blue-50 border border-blue-200 p-4 rounded-md space-y-2">
            <p className="text-sm font-medium text-blue-900">{t('penalty.workedExampleLabel')}</p>
            <p className="text-sm text-blue-800">
              {t('penalty.workedExampleText', {
                fee: exampleFeeAmount.toFixed(2),
                daysLate: exampleDaysLate,
                penalty: computedPenalty.toFixed(2),
                type: penaltyType === 'PERCENTAGE' ? '%' : '€',
              })}
            </p>
          </div>

          {/* Error/Success Messages */}
          {error && <div className="bg-red-50 border border-red-200 text-red-800 p-3 rounded-md text-sm">{error}</div>}
          {success && (
            <div className="bg-green-50 border border-green-200 text-green-800 p-3 rounded-md text-sm">
              {t('penalty.saveSuccess')}
            </div>
          )}

          {/* Submit Button */}
          <Button type="submit" disabled={isPending} className="w-full sm:w-auto">
            {isPending ? t('penalty.saving') : t('penalty.save')}
          </Button>
        </form>
      </CardContent>
    </Card>
  );
}
