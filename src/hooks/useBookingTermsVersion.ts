import { useEffect, useState } from 'react';
import { supabase } from '@/utils/supabase/client';
import { BOOKING_TERMS_VERSION } from '@/lib/bookingRules';

export function useBookingTermsVersion() {
  const [version, setVersion] = useState(BOOKING_TERMS_VERSION);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    let active = true;
    void supabase
      .from('policy_versions')
      .select('id')
      .eq('status', 'published')
      .order('published_at', { ascending: false })
      .limit(1)
      .maybeSingle()
      .then(({ data, error }) => {
        if (!active) return;
        if (error) {
          setVersion('');
        } else {
          setVersion(data?.id || BOOKING_TERMS_VERSION);
        }
        setLoading(false);
      })
      .catch(() => {
        if (!active) return;
        setVersion('');
        setLoading(false);
      });
    return () => { active = false; };
  }, []);

  return { version, loading };
}
