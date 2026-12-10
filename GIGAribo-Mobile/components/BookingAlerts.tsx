import React from 'react';
import { router } from 'expo-router';
import { Toast } from '@/components/Toast';
import { useMarketplace } from '@/context/MarketplaceContext';

/**
 * Pop-ups for bookings:
 * - providers: a customer booked one of their services
 * - customers: a provider accepted, declined or completed their booking
 */
export function BookingAlerts() {
  const { bookingAlert, requestAlert } = useMarketplace();
  const answerTitle = requestAlert?.status === 'proposal'
    ? 'Confirm your request'
    : requestAlert?.status === 'confirmed'
      ? 'Booking accepted'
      : requestAlert?.status === 'completed'
        ? 'Booking completed'
        : 'Booking declined';
  const answerDetail = requestAlert
    ? requestAlert.status === 'proposal'
      ? `${requestAlert.provider} sent the final details for ${requestAlert.serviceTitle}. Tap to confirm`
      : requestAlert.status === 'confirmed'
      ? `${requestAlert.provider} accepted ${requestAlert.serviceTitle}`
      : requestAlert.status === 'completed'
        ? `${requestAlert.serviceTitle} is done. Tap to rate it`
        : `${requestAlert.provider} could not take ${requestAlert.serviceTitle}`
    : undefined;
  return (
    <>
      <Toast
        trigger={bookingAlert ? bookingAlert.id : null}
        title={bookingAlert?.chat ? 'New chat request' : 'New booking'}
        detail={bookingAlert ? (bookingAlert.chat ? `${bookingAlert.customerName} wants to book ${bookingAlert.serviceTitle}` : `${bookingAlert.customerName} booked ${bookingAlert.serviceTitle}`) : undefined}
        onPress={() => router.push(bookingAlert?.chat ? { pathname: '/chat/[id]', params: { id: bookingAlert.id } } : '/bookings')}
        duration={5000}
      />
      <Toast
        trigger={requestAlert ? requestAlert.id : null}
        title={answerTitle}
        detail={answerDetail}
        onPress={() => router.push(requestAlert?.status === 'proposal'
          ? { pathname: '/chat/[id]', params: { id: requestAlert.requestId } }
          : requestAlert?.status === 'completed'
          ? { pathname: '/(tabs)/requests', params: { tab: 'history', rate: requestAlert.requestId, t: String(Date.now()) } }
          : { pathname: '/(tabs)/requests', params: { tab: requestAlert?.status === 'confirmed' ? 'active' : 'pending' } })}
        duration={5000}
      />
    </>
  );
}