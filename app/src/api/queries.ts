/** Data for the student screens, polled every 20 seconds (CLAUDE.md Section 5). */
import { keepPreviousData, useMutation, useQuery, useQueryClient } from '@tanstack/react-query';

import type { Language } from '@/theme/tokens';
import { api } from './client';
import { POLL_MS } from './queryClient';
import type {
  AdminProfessor,
  AdminReports,
  AdminStudent,
  AppNotification,
  Appointment,
  Block,
  BookingPeriod,
  ChatClosure,
  ChatMessage,
  College,
  Conversation,
  DaySlots,
  Department,
  ManualStatus,
  MyStatus,
  Office,
  Page,
  Photo,
  ProfessorDetail,
  ProfessorSummary,
  Repeats,
  Topic,
  Unread,
} from './types';

export const queryKeys = {
  pins: ['pins'] as const,
  professors: ['professors'] as const,
  department: (departmentId: number, language: Language) =>
    ['professors', 'department', departmentId, language] as const,
  search: (filters: SearchFilters, language: Language) =>
    ['professors', 'search', filters, language] as const,
  professor: (id: number) => ['professor', id] as const,
  slots: (id: number, date: string, exclude?: number) =>
    ['professor', id, 'slots', date, exclude ?? 0] as const,
  departments: ['departments'] as const,
  colleges: ['colleges'] as const,
  offices: ['offices'] as const,
  photo: (userId: number, version: string) => ['photo', userId, version] as const,
  appointments: ['appointments'] as const,
  appointmentList: (scope: 'upcoming' | 'past') => ['appointments', 'list', scope] as const,
  nextAppointment: ['appointments', 'next'] as const,
  requests: ['appointments', 'requests'] as const,
  earlierStarts: (id: number) => ['appointments', id, 'earlier'] as const,
  myStatus: ['me', 'status'] as const,
  mySchedule: ['me', 'schedule'] as const,
  myRanges: (kind: RangeKind) => ['me', kind] as const,
  admin: (resource: AdminResource) => ['admin', resource] as const,
  conversations: ['chat'] as const,
  messages: (id: number) => ['chat', id] as const,
  notifications: ['notifications'] as const,
  unread: ['notifications', 'unread'] as const,
};

export interface SearchFilters {
  query: string;
  departmentIds?: number[];
  statuses?: string[];
  officeHoursToday?: boolean;
}

export function usePins() {
  return useQuery({
    queryKey: queryKeys.pins,
    queryFn: () => api<Page<ProfessorSummary>>('/me/pins?limit=50').then((page) => page.items),
    refetchInterval: POLL_MS,
  });
}

/** Professors of one department, in office first, then by name (sorted by the API). */
export function useDepartmentProfessors(departmentId: number, language: Language) {
  return useQuery({
    queryKey: queryKeys.department(departmentId, language),
    queryFn: () =>
      api<Page<ProfessorSummary>>(
        `/professors?department_id=${departmentId}&lang=${language}&limit=50`,
      ).then((page) => page.items),
    enabled: departmentId > 0,
    refetchInterval: POLL_MS,
  });
}

/**
 * Arabic-aware search by name or department (normalization happens in the API), with the
 * Search tab's filters. Runs only when there is a query or a filter.
 */
/**
 * Professors matching a search and filters, in office first. With nothing typed or chosen it
 * asks for nothing, unless `all` is set: then it lists every professor (the Search screen).
 */
export function useProfessorSearch(filters: SearchFilters, language: Language, all = false) {
  const query = filters.query.trim();
  const params = new URLSearchParams({ lang: language, limit: '50' });
  if (query) params.set('q', query);
  for (const id of filters.departmentIds ?? []) params.append('department_id', String(id));
  for (const status of filters.statuses ?? []) params.append('status', status);
  if (filters.officeHoursToday) params.set('has_office_hours_today', 'true');
  const active =
    query.length > 0 ||
    !!filters.departmentIds?.length ||
    !!filters.statuses?.length ||
    !!filters.officeHoursToday;
  return useQuery({
    queryKey: queryKeys.search({ ...filters, query }, language),
    queryFn: () => api<Page<ProfessorSummary>>(`/professors?${params}`).then((page) => page.items),
    enabled: active || all,
    placeholderData: keepPreviousData,
    refetchInterval: POLL_MS,
  });
}

export function useDepartments() {
  return useQuery({
    queryKey: queryKeys.departments,
    queryFn: () => api<Page<Department>>('/departments?limit=100').then((page) => page.items),
    staleTime: 10 * 60_000,
  });
}

export function useColleges() {
  return useQuery({
    queryKey: queryKeys.colleges,
    queryFn: () => api<Page<College>>('/colleges?limit=100').then((page) => page.items),
    staleTime: 10 * 60_000,
  });
}

/** The offices a professor can choose from (professors and admins). */
export function useOffices(enabled = true) {
  return useQuery({
    queryKey: queryKeys.offices,
    queryFn: () => api<Page<Office>>('/offices?limit=100').then((page) => page.items),
    staleTime: 10 * 60_000,
    enabled,
  });
}

/**
 * A person's profile photo as a data URL, or null without one. `version` is the person's
 * photo_updated_at: a new photo is a new key, so an unchanged one is never fetched twice.
 */
export function usePhoto(userId: number, version: string | null | undefined) {
  return useQuery({
    queryKey: queryKeys.photo(userId, version ?? ''),
    queryFn: () =>
      api<Photo>(`/users/${userId}/photo?v=${encodeURIComponent(version ?? '')}`).then(
        (photo) => `data:${photo.content_type};base64,${photo.data}`,
      ),
    enabled: !!version,
    staleTime: Infinity,
  });
}

/** A professor's profile with live status and today's timeline. */
export function useProfessor(id: number) {
  return useQuery({
    queryKey: queryKeys.professor(id),
    queryFn: () => api<ProfessorDetail>(`/professors/${id}`),
    enabled: id > 0,
    refetchInterval: POLL_MS,
  });
}

/** Bookable times on one Riyadh day; taken and past times come back marked unavailable. */
/** A day's starts. `exclude`: the professor's own appointment being moved counts as free. */
export function useSlots(id: number, date: string | null, exclude?: number) {
  return useQuery({
    queryKey: queryKeys.slots(id, date ?? '', exclude),
    queryFn: () =>
      api<DaySlots>(`/professors/${id}/slots?date=${date}${exclude ? `&exclude=${exclude}` : ''}`),
    enabled: id > 0 && !!date,
  });
}

export interface BookingInput {
  professor_id: number;
  starts_at: string;
  /** Length in 5-minute steps. */
  minutes: number;
  topic: Topic | null;
  note: string | null;
}

export function useBook() {
  const client = useQueryClient();
  return useMutation({
    mutationFn: (booking: BookingInput) => api<Appointment>('/appointments', 'POST', booking),
    onSettled: (_data, _error, booking) => {
      client.invalidateQueries({ queryKey: queryKeys.appointments });
      client.invalidateQueries({ queryKey: ['professor', booking.professor_id] });
    },
  });
}

export function useAppointments(scope: 'upcoming' | 'past') {
  return useQuery({
    queryKey: queryKeys.appointmentList(scope),
    queryFn: () =>
      api<Page<Appointment>>(`/appointments?scope=${scope}&limit=100`).then((page) => page.items),
    refetchInterval: POLL_MS,
  });
}

export type AppointmentAction = 'approve' | 'decline' | 'cancel' | 'complete' | 'no-show';

export function useAppointmentAction() {
  const client = useQueryClient();
  return useMutation({
    mutationFn: ({
      id,
      action,
      reason,
    }: {
      id: number;
      action: AppointmentAction;
      /** Only with a professor's decline or cancel: the optional reason the student sees. */
      reason?: string;
    }) =>
      api<Appointment>(
        `/appointments/${id}/${action}`,
        'POST',
        reason?.trim() ? { reason: reason.trim() } : undefined,
      ),
    onSettled: () => client.invalidateQueries({ queryKey: queryKeys.appointments }),
  });
}

/** The professor suggests another start for a request; its length stays (2026-11-18). */
export function useProposeTime() {
  const client = useQueryClient();
  return useMutation({
    mutationFn: ({ id, starts_at }: { id: number; starts_at: string }) =>
      api<Appointment>(`/appointments/${id}/propose`, 'POST', { starts_at }),
    onSettled: () => client.invalidateQueries({ queryKey: queryKeys.appointments }),
  });
}

/** The student takes the suggested time or keeps their own (2026-11-18). */
export function useAnswerProposal() {
  const client = useQueryClient();
  return useMutation({
    mutationFn: ({ id, accept }: { id: number; accept: boolean }) =>
      api<Appointment>(`/appointments/${id}/proposal/${accept ? 'accept' : 'decline'}`, 'POST'),
    onSettled: () => {
      client.invalidateQueries({ queryKey: queryKeys.appointments });
      client.invalidateQueries({ queryKey: queryKeys.notifications });
    },
  });
}

/** Earlier free starts the same day where the student's appointment fits (to move it). */
export function useEarlierStarts(id: number | null) {
  return useQuery({
    queryKey: queryKeys.earlierStarts(id ?? 0),
    queryFn: () =>
      api<{ appointment_id: number; starts: string[] }>(`/appointments/${id}/earlier-starts`).then(
        (body) => body.starts,
      ),
    enabled: id !== null,
  });
}

export function useMoveAppointment() {
  const client = useQueryClient();
  return useMutation({
    mutationFn: ({ id, startsAt }: { id: number; startsAt: string }) =>
      api<Appointment>(`/appointments/${id}/move`, 'POST', { starts_at: startsAt }),
    onSettled: () => {
      client.invalidateQueries({ queryKey: queryKeys.appointments });
      client.invalidateQueries({ queryKey: queryKeys.notifications });
    },
  });
}

/** For professors: their upcoming appointments (pending requests and approved ones). */
export function useRequests() {
  return useQuery({
    queryKey: queryKeys.requests,
    queryFn: () =>
      api<Page<Appointment>>(
        '/appointments?scope=upcoming&status=pending&status=approved&limit=100',
      ).then((page) => page.items),
    refetchInterval: POLL_MS,
  });
}

export function useMyStatus() {
  return useQuery({
    queryKey: queryKeys.myStatus,
    queryFn: () => api<MyStatus>('/me/status'),
    refetchInterval: POLL_MS,
  });
}

export interface StatusInput {
  status: ManualStatus;
  note?: string | null;
  /** Return time (UTC ISO); without one the status lasts until the end of the Riyadh day. */
  expires_at?: string | null;
}

/** One-tap status change, shown at once and rolled back if the API refuses. */
export function useSetStatus() {
  const client = useQueryClient();
  return useMutation({
    mutationFn: (input: StatusInput | null) =>
      input ? api<MyStatus>('/me/status', 'POST', input) : api<MyStatus>('/me/status', 'DELETE'),
    onMutate: async (input) => {
      await client.cancelQueries({ queryKey: queryKeys.myStatus });
      const previous = client.getQueryData<MyStatus>(queryKeys.myStatus);
      if (input && previous) {
        client.setQueryData<MyStatus>(queryKeys.myStatus, {
          ...previous,
          status: input.status,
          confirmed: true,
          source: 'override',
          note: input.note ?? null,
          until: input.expires_at ?? null,
          updated_at: new Date().toISOString(),
        });
      }
      return { previous };
    },
    onError: (_error, _input, context) =>
      client.setQueryData(queryKeys.myStatus, context?.previous),
    onSuccess: (status) => client.setQueryData(queryKeys.myStatus, status),
    onSettled: () => client.invalidateQueries({ queryKey: ['professor'] }),
  });
}

export function useMySchedule() {
  return useQuery({
    queryKey: queryKeys.mySchedule,
    queryFn: () => api<Page<Block>>('/me/schedule?limit=100').then((page) => page.items),
  });
}

export type BlockInput = Omit<Block, 'block_id' | 'skipped_dates'>;

export function useSaveBlock() {
  const client = useQueryClient();
  return useMutation({
    mutationFn: ({ id, block }: { id: number | null; block: BlockInput }) =>
      id === null
        ? api<Block>('/me/schedule', 'POST', block)
        : api<Block>(`/me/schedule/${id}`, 'PUT', block),
    onSettled: () => {
      client.invalidateQueries({ queryKey: queryKeys.mySchedule });
      client.invalidateQueries({ queryKey: ['professor'] });
    },
  });
}

export function useDeleteBlock() {
  const client = useQueryClient();
  return useMutation({
    mutationFn: (id: number) => api<void>(`/me/schedule/${id}`, 'DELETE'),
    onSettled: () => {
      client.invalidateQueries({ queryKey: queryKeys.mySchedule });
      client.invalidateQueries({ queryKey: ['professor'] });
    },
  });
}

/** Times that are not timetable blocks: booking periods and chat closed hours. */
export type RangeKind = 'booking-periods' | 'chat-closed-hours';
export interface WeeklyRange extends Repeats {
  id: number;
  start_time: string;
  end_time: string;
}
export type RangeInput = Omit<WeeklyRange, 'id' | 'skipped_dates'>;

const rangeOf = ({ period_id, closure_id, ...row }: BookingPeriod & ChatClosure): WeeklyRange => ({
  id: period_id ?? closure_id,
  ...row,
});

export function useMyRanges(kind: RangeKind) {
  return useQuery({
    queryKey: queryKeys.myRanges(kind),
    queryFn: () =>
      api<Page<BookingPeriod & ChatClosure>>(`/me/${kind}?limit=100`).then((page) =>
        page.items.map(rangeOf),
      ),
  });
}

function useRangeSettled(kind: RangeKind) {
  const client = useQueryClient();
  return () => {
    client.invalidateQueries({ queryKey: queryKeys.myRanges(kind) });
    // Profiles show booking periods and closed hours; conversations show closed hours.
    client.invalidateQueries({ queryKey: ['professor'] });
    if (kind === 'chat-closed-hours')
      client.invalidateQueries({ queryKey: queryKeys.conversations });
  };
}

export function useSaveRange(kind: RangeKind) {
  const onSettled = useRangeSettled(kind);
  return useMutation({
    mutationFn: ({ id, range }: { id: number | null; range: RangeInput }) =>
      id === null
        ? api<unknown>(`/me/${kind}`, 'POST', range)
        : api<unknown>(`/me/${kind}/${id}`, 'PUT', range),
    onSettled,
  });
}

export function useDeleteRange(kind: RangeKind) {
  const onSettled = useRangeSettled(kind);
  return useMutation({
    mutationFn: (id: number) => api<void>(`/me/${kind}/${id}`, 'DELETE'),
    onSettled,
  });
}

/**
 * Leave one date out of a weekly block, booking period or closed hours, or bring it back
 * (POST and DELETE /me/{path}/{id}/skips).
 */
export function useSkipDate(path: 'schedule' | RangeKind) {
  const client = useQueryClient();
  return useMutation({
    mutationFn: ({ id, date, skip }: { id: number; date: string; skip: boolean }) =>
      skip
        ? api<unknown>(`/me/${path}/${id}/skips`, 'POST', { skip_date: date })
        : api<unknown>(`/me/${path}/${id}/skips/${date}`, 'DELETE'),
    onSettled: () => {
      client.invalidateQueries({
        queryKey: path === 'schedule' ? queryKeys.mySchedule : queryKeys.myRanges(path),
      });
      client.invalidateQueries({ queryKey: ['professor'] });
      if (path === 'chat-closed-hours')
        client.invalidateQueries({ queryKey: queryKeys.conversations });
    },
  });
}

// --- admin ------------------------------------------------------------------------

export type AdminResource = 'departments' | 'offices' | 'professors' | 'students';
export interface AdminRows {
  departments: Department;
  offices: Office;
  professors: AdminProfessor;
  students: AdminStudent;
}

export function useAdminList<R extends AdminResource>(resource: R) {
  return useQuery({
    queryKey: queryKeys.admin(resource),
    queryFn: () =>
      api<Page<AdminRows[R]>>(`/admin/${resource}?limit=100`).then((page) => page.items),
  });
}

/** The overview's reports: appointments per professor and per hour of the day. */
export function useAdminReports() {
  return useQuery({
    queryKey: ['admin', 'reports'] as const,
    queryFn: () => api<AdminReports>('/admin/reports'),
  });
}

/** Create (id null), update (id and body) or delete (id, body null) one admin row. */
export function useAdminSave(resource: AdminResource) {
  const client = useQueryClient();
  return useMutation({
    mutationFn: ({ id, body }: { id: number | null; body: Record<string, unknown> | null }) =>
      id === null
        ? api<unknown>(`/admin/${resource}`, 'POST', body)
        : body === null
          ? api<void>(`/admin/${resource}/${id}`, 'DELETE')
          : api<unknown>(`/admin/${resource}/${id}`, 'PATCH', body),
    onSettled: () => {
      client.invalidateQueries({ queryKey: ['admin'] });
      client.invalidateQueries({ queryKey: queryKeys.departments });
    },
  });
}

/** The soonest pending or approved appointment that has not ended, or null. */
export function useNextAppointment() {
  return useQuery({
    queryKey: queryKeys.nextAppointment,
    queryFn: () =>
      api<Page<Appointment>>(
        '/appointments?scope=upcoming&status=pending&status=approved&limit=1',
      ).then((page) => page.items[0] ?? null),
    refetchInterval: POLL_MS,
  });
}

type ProfessorLists = [readonly unknown[], ProfessorSummary[] | undefined][];

/** Pin or unpin, shown at once and rolled back if the API refuses (DESIGN.md Section 5). */
export function usePinToggle() {
  const client = useQueryClient();
  return useMutation({
    mutationFn: ({ professor, pin }: { professor: ProfessorSummary; pin: boolean }) =>
      api<void>(`/me/pins/${professor.professor_id}`, pin ? 'PUT' : 'DELETE'),
    onMutate: async ({ professor, pin }) => {
      await client.cancelQueries({ queryKey: queryKeys.professors });
      await client.cancelQueries({ queryKey: queryKeys.pins });
      const lists: ProfessorLists = client.getQueriesData<ProfessorSummary[]>({
        queryKey: queryKeys.professors,
      });
      const pins = client.getQueryData<ProfessorSummary[]>(queryKeys.pins);
      const mark = (p: ProfessorSummary) =>
        p.professor_id === professor.professor_id ? { ...p, is_pinned: pin } : p;
      for (const [key, rows] of lists) if (rows) client.setQueryData(key, rows.map(mark));
      client.setQueryData<ProfessorSummary[]>(queryKeys.pins, (current = []) =>
        pin
          ? [...current.filter((p) => p.professor_id !== professor.professor_id), mark(professor)]
          : current.filter((p) => p.professor_id !== professor.professor_id),
      );
      return { lists, pins };
    },
    onError: (_error, _variables, context) => {
      for (const [key, rows] of context?.lists ?? []) client.setQueryData(key, rows);
      client.setQueryData(queryKeys.pins, context?.pins);
    },
    onSettled: () => {
      client.invalidateQueries({ queryKey: queryKeys.pins });
      client.invalidateQueries({ queryKey: queryKeys.professors });
    },
  });
}

/** "Tell me when they're in": the profile shows the watch at once; the server's answer wins. */
export function useWatchToggle() {
  const client = useQueryClient();
  return useMutation({
    mutationFn: ({ professor, on }: { professor: ProfessorDetail; on: boolean }) =>
      api<void>(`/me/watches/${professor.professor_id}`, on ? 'PUT' : 'DELETE'),
    onMutate: async ({ professor, on }) => {
      const key = queryKeys.professor(professor.professor_id);
      await client.cancelQueries({ queryKey: key });
      const before = client.getQueryData<ProfessorDetail>(key);
      const ends = new Date(Date.now() + 7 * 24 * 60 * 60 * 1000).toISOString();
      client.setQueryData<ProfessorDetail>(key, (current) =>
        current ? { ...current, watching_until: on ? ends : null } : current,
      );
      return { key, before };
    },
    onError: (_error, _variables, context) => {
      if (context) client.setQueryData(context.key, context.before);
    },
    onSettled: (_data, _error, { professor }) => {
      client.invalidateQueries({ queryKey: queryKeys.professor(professor.professor_id) });
    },
  });
}

// --- chat and notifications (P5) ------------------------------------------------

/** An open thread polls a little faster than lists (still within 15-30 s, CLAUDE.md Section 5). */
export const THREAD_POLL_MS = 15_000;

export function useConversations() {
  return useQuery({
    queryKey: queryKeys.conversations,
    queryFn: () => api<Page<Conversation>>('/conversations?limit=100').then((page) => page.items),
    refetchInterval: POLL_MS,
  });
}

/** The latest 100 messages, newest first (the thread list is inverted). */
export function useMessages(conversationId: number) {
  return useQuery({
    queryKey: queryKeys.messages(conversationId),
    queryFn: () =>
      api<Page<ChatMessage>>(`/conversations/${conversationId}/messages?limit=100`).then(
        (page) => page.items,
      ),
    enabled: conversationId > 0,
    refetchInterval: THREAD_POLL_MS,
  });
}

/** Open (or reopen) the conversation with a professor (students) or a student (professors). */
export function useOpenConversation() {
  const client = useQueryClient();
  return useMutation({
    mutationFn: (other: { professor_id: number } | { student_id: number }) =>
      api<Conversation>('/conversations', 'POST', other),
    onSuccess: () => client.invalidateQueries({ queryKey: queryKeys.conversations }),
  });
}

export function useSendMessage(conversationId: number) {
  const client = useQueryClient();
  return useMutation({
    mutationFn: (message: { body: string; reply_to_id: number | null }) =>
      api<ChatMessage>(`/conversations/${conversationId}/messages`, 'POST', message),
    onSuccess: (message) => {
      client.setQueryData<ChatMessage[]>(queryKeys.messages(conversationId), (current = []) => [
        message,
        ...current.filter((m) => m.message_id !== message.message_id),
      ]);
      client.invalidateQueries({ queryKey: queryKeys.conversations });
    },
  });
}

/** Puts the server's copy of a changed message into the thread, and refreshes the list. */
function useReplaceMessage(conversationId: number) {
  const client = useQueryClient();
  return (message: ChatMessage) => {
    client.setQueryData<ChatMessage[]>(queryKeys.messages(conversationId), (current) =>
      current?.map((m) => (m.message_id === message.message_id ? message : m)),
    );
    client.invalidateQueries({ queryKey: queryKeys.messages(conversationId) });
    client.invalidateQueries({ queryKey: queryKeys.conversations });
  };
}

/** Changes the text of my message (within 15 minutes of sending it). */
export function useEditMessage(conversationId: number) {
  const onSuccess = useReplaceMessage(conversationId);
  return useMutation({
    mutationFn: ({ id, body }: { id: number; body: string }) =>
      api<ChatMessage>(`/conversations/${conversationId}/messages/${id}`, 'PATCH', { body }),
    onSuccess,
  });
}

/** Deletes my message for both sides; its place stays, marked deleted. */
export function useDeleteMessage(conversationId: number) {
  const onSuccess = useReplaceMessage(conversationId);
  return useMutation({
    mutationFn: (id: number) =>
      api<ChatMessage>(`/conversations/${conversationId}/messages/${id}`, 'DELETE'),
    onSuccess,
  });
}

/** Marks the other side's messages read (they see "Read") and clears the badge. */
export function useMarkConversationRead(conversationId: number) {
  const client = useQueryClient();
  return useMutation({
    mutationFn: () => api<void>(`/conversations/${conversationId}/read`, 'POST'),
    onSuccess: () => {
      // Show the other side's messages as read at once; the refetch below confirms it.
      const readAt = new Date().toISOString();
      client.setQueryData<ChatMessage[]>(queryKeys.messages(conversationId), (current) =>
        current?.map((m) => (m.mine || m.read_at ? m : { ...m, read_at: readAt })),
      );
      client.invalidateQueries({ queryKey: queryKeys.conversations });
      client.invalidateQueries({ queryKey: queryKeys.notifications });
    },
  });
}

export function useNotifications(enabled = true) {
  return useQuery({
    queryKey: queryKeys.notifications,
    queryFn: () => api<Page<AppNotification>>('/notifications?limit=50').then((page) => page.items),
    enabled,
    refetchInterval: POLL_MS,
  });
}

export function useUnread(enabled = true) {
  return useQuery({
    queryKey: queryKeys.unread,
    queryFn: () => api<Unread>('/notifications/unread'),
    enabled,
    refetchInterval: POLL_MS,
  });
}

/** Mark some notifications read, or all of them when ids is null. */
export function useMarkNotificationsRead() {
  const client = useQueryClient();
  return useMutation({
    mutationFn: (ids: number[] | null) =>
      api<void>('/notifications/read', 'POST', ids === null ? {} : { ids }),
    onSettled: () => client.invalidateQueries({ queryKey: queryKeys.notifications }),
  });
}
