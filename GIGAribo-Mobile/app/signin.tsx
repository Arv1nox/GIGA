import { useEffect } from 'react';
import { router } from 'expo-router';

/** Keep older links pointed at the current email-and-password login screen. */
export default function SignInRedirect() {
  useEffect(() => {
    router.replace('/login');
  }, []);
  return null;
}
