/** Booking by visitors: open times, holds, confirmation and changes through the emailed link. */
import {
  bookingResponseSchema,
  HORIZON_DAYS,
  holdResultSchema,
  slotsResponseSchema,
  type BookingDetailsInput,
  type ConsultationMode,
  type CreateHold,
} from '@casebridge/shared';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { apiPatch, apiPost, apiGet, ApiError } from '@/lib/api';
import { todayInPakistan } from '@/lib/dates';

const base = '/api/v1/public';
const slotsKey = ['public', 'slots'] as const;

/** Every open time of a lawyer from today to the end of the booking window. */
export function useSlots(slug: string, enabled = true) {
  return useQuery({
    queryKey: [...slotsKey, slug],
    queryFn: () =>
      apiGet(
        `${base}/lawyers/${encodeURIComponent(slug)}/slots?from=${todayInPakistan()}&days=${HORIZON_DAYS + 1}`,
        slotsResponseSchema,
      ),
    enabled: enabled && slug !== '',
    // Other people book too, so do not trust an old list.
    staleTime: 0,
  });
}

function useRefreshSlots() {
  const queryClient = useQueryClient();
  return () => queryClient.invalidateQueries({ queryKey: slotsKey });
}

export function useHoldSlot() {
  const refresh = useRefreshSlots();
  return useMutation({
    mutationFn: (input: CreateHold) => apiPost(`${base}/bookings/hold`, input, holdResultSchema),
    onError: () => refresh(),
  });
}

/** Gives a held time back. Nothing depends on it succeeding: the hold lapses by itself. */
export function useReleaseHold() {
  const refresh = useRefreshSlots();
  return useMutation({
    mutationFn: ({ id, holdToken }: { id: string; holdToken: string }) =>
      apiPost(`${base}/bookings/${id}/release`, { holdToken }),
    onSettled: () => refresh(),
  });
}

export function useConfirmBooking() {
  const refresh = useRefreshSlots();
  return useMutation({
    mutationFn: async ({ id, ...input }: BookingDetailsInput & { id: string; holdToken: string }) =>
      (await apiPost(`${base}/bookings/${id}/confirm`, input, bookingResponseSchema)).booking,
    onSuccess: () => refresh(),
  });
}

const bookingKey = (id: string) => ['public', 'booking', id] as const;

/** The booking behind an emailed link. */
export function useManagedBooking(id: string, token: string | null) {
  return useQuery({
    queryKey: bookingKey(id),
    queryFn: async () =>
      (await apiPost(`${base}/bookings/${id}/lookup`, { token }, bookingResponseSchema)).booking,
    enabled: token !== null,
    retry: (count, error) => !(error instanceof ApiError && error.status < 500) && count < 1,
    refetchOnWindowFocus: false,
  });
}

function useBookingChange<Input>(id: string, request: (input: Input) => Promise<unknown>) {
  const queryClient = useQueryClient();
  const refresh = useRefreshSlots();
  return useMutation({
    mutationFn: request,
    onSuccess: (response) => {
      queryClient.setQueryData(bookingKey(id), bookingResponseSchema.parse(response).booking);
      return refresh();
    },
    onError: () => refresh(),
  });
}

export const useReschedule = (id: string, token: string) =>
  useBookingChange(id, (input: { start: string; mode: ConsultationMode }) =>
    apiPatch(`${base}/bookings/${id}/reschedule`, { token, ...input }, bookingResponseSchema),
  );

export const useCancelBooking = (id: string, token: string) =>
  useBookingChange(id, () =>
    apiPost(`${base}/bookings/${id}/cancel`, { token }, bookingResponseSchema),
  );
