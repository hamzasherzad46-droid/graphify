import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { supabase } from '@/lib/supabase';
import { useAuth } from '@/features/auth/AuthProvider';

export interface Profile {
  id: string;
  uni_id: string | null;
  display_name: string | null;
  course: string | null;
  year: number | null;
  birth_year: number | null;
  verified_at: string | null;
  is_admin: boolean;
}

export interface ProfileWithProgress {
  profile: Profile;
  enrolmentCount: number;
}

export const profileKey = (userId: string | undefined) => ['profile', userId] as const;

async function fetchProfile(userId: string): Promise<ProfileWithProgress> {
  const [p, e] = await Promise.all([
    supabase
      .from('profiles')
      .select('id, uni_id, display_name, course, year, birth_year, verified_at, is_admin')
      .eq('id', userId)
      .single(),
    supabase.from('enrolments').select('module_id', { count: 'exact', head: true }).eq('user_id', userId),
  ]);
  if (p.error) throw p.error;
  if (e.error) throw e.error;
  return { profile: p.data as Profile, enrolmentCount: e.count ?? 0 };
}

export function useProfile() {
  const { session } = useAuth();
  const userId = session?.user.id;
  return useQuery({
    queryKey: profileKey(userId),
    queryFn: () => fetchProfile(userId as string),
    enabled: !!userId,
  });
}

export type OnboardingStep = 'birth-year' | 'university' | 'course' | 'modules' | 'done';

/** The first onboarding question this person hasn't answered yet. */
export function nextOnboardingStep(data: ProfileWithProgress): OnboardingStep {
  const { profile, enrolmentCount } = data;
  if (profile.birth_year === null) return 'birth-year';
  if (profile.uni_id === null) return 'university';
  if (!profile.display_name || !profile.course || profile.year === null) return 'course';
  if (enrolmentCount === 0) return 'modules';
  return 'done';
}

export type ProfileUpdate = Partial<Pick<Profile, 'uni_id' | 'display_name' | 'course' | 'year' | 'birth_year'>>;

export function useUpdateProfile() {
  const { session } = useAuth();
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async (changes: ProfileUpdate) => {
      if (!session) throw new Error('Not signed in');
      const { error } = await supabase.from('profiles').update(changes).eq('id', session.user.id);
      if (error) throw error;
    },
    onSuccess: () => qc.invalidateQueries({ queryKey: profileKey(session?.user.id) }),
  });
}
