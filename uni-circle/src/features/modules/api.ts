import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { supabase } from '@/lib/supabase';
import { useAuth } from '@/features/auth/AuthProvider';
import { moduleColours } from '@/theme/tokens';

export interface Module {
  id: string;
  code: string;
  title: string;
}

/** All modules at the student's university (the database limits it to their uni). */
export function useUniModules() {
  return useQuery({
    queryKey: ['modules'],
    queryFn: async () => {
      const { data, error } = await supabase.from('modules').select('id, code, title').order('code');
      if (error) throw error;
      return data as Module[];
    },
  });
}

export function useMyModuleIds() {
  const { session } = useAuth();
  return useQuery({
    queryKey: ['enrolments', session?.user.id],
    enabled: !!session,
    queryFn: async () => {
      const { data, error } = await supabase.from('enrolments').select('module_id');
      if (error) throw error;
      return new Set((data as { module_id: string }[]).map((r) => r.module_id));
    },
  });
}

/** Filters by code or title, case-insensitively. */
export function filterModules(modules: Module[], query: string): Module[] {
  const q = query.trim().toLowerCase();
  if (!q) return modules;
  return modules.filter((m) => m.code.toLowerCase().includes(q) || m.title.toLowerCase().includes(q));
}

export function useModuleMutations() {
  const { session } = useAuth();
  const qc = useQueryClient();
  const userId = session?.user.id;
  // The profile query (which decides when onboarding is finished) is refreshed
  // only when the student taps Finish, so picking a first module doesn't
  // whisk them out of the module list.
  const refresh = () =>
    Promise.all([
      qc.invalidateQueries({ queryKey: ['enrolments', userId] }),
      qc.invalidateQueries({ queryKey: ['modules'] }),
    ]);

  const enrol = useMutation({
    mutationFn: async ({ moduleId, colourIndex }: { moduleId: string; colourIndex: number }) => {
      if (!userId) throw new Error('Not signed in');
      const colour = moduleColours[colourIndex % moduleColours.length];
      const { error } = await supabase.from('enrolments').insert({ user_id: userId, module_id: moduleId, colour });
      if (error) throw error;
    },
    onSuccess: refresh,
  });

  const unenrol = useMutation({
    mutationFn: async (moduleId: string) => {
      const { error } = await supabase.from('enrolments').delete().eq('module_id', moduleId);
      if (error) throw error;
    },
    onSuccess: refresh,
  });

  /** Adds a module that isn't in the list yet, then enrols in it. */
  const create = useMutation({
    mutationFn: async ({ code, title, uniId, colourIndex }: { code: string; title: string; uniId: string; colourIndex: number }) => {
      if (!userId) throw new Error('Not signed in');
      const { data, error } = await supabase
        .from('modules')
        .insert({ uni_id: uniId, code: code.trim().toUpperCase(), title: title.trim(), created_by: userId })
        .select('id')
        .single();
      if (error) {
        if (error.code === '23505') throw new Error('That module code already exists. Search for it above.');
        throw error;
      }
      const colour = moduleColours[colourIndex % moduleColours.length];
      const enrolled = await supabase.from('enrolments').insert({ user_id: userId, module_id: (data as { id: string }).id, colour });
      if (enrolled.error) throw enrolled.error;
    },
    onSuccess: refresh,
  });

  return { enrol, unenrol, create };
}
