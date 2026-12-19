import type { components } from './schema';
import type { components as service } from './service';
export type GoalSaveInput = components['schemas']['GoalSaveInput'];
export type GoalState = components['schemas']['GoalState'];
export type LegacyGoalInput = components['schemas']['LegacyGoalInput'];
export type SavedPlan = components['schemas']['SavedPlan'];
type OnboardingBudgetInput = components['schemas']['OnboardingBudgetInput'];
type OnboardingBudget = components['schemas']['OnboardingBudget'];
type OnboardingPreviewInput = components['schemas']['OnboardingPreviewInput'];
export type OnboardingPreview = components['schemas']['OnboardingPreview'];
export type Session = service['schemas']['Session'];
type LoginInput = service['schemas']['LoginInput'];
export class ApiError extends Error {
  readonly status: number;
  readonly code: string | null;

  constructor(message: string, status: number, code: string | null = null) {
    super(message);
    this.name = 'ApiError';
    this.status = status;
    this.code = code;
  }
}
function csrfToken(): string {
  return (
    document.cookie
      .split('; ')
      .find((part) => part.startsWith('csrftoken='))
      ?.slice(10) ?? ''
  );
}
export async function request<T>(
  path: string,
  body?: unknown,
  {
    idempotencyKey,
    expectedAccount,
    method = body === undefined ? 'GET' : 'POST',
  }: {
    idempotencyKey?: string | undefined;
    expectedAccount?: string | undefined;
    method?: 'GET' | 'POST' | 'PUT';
  } = {},
): Promise<T> {
  let response: Response;
  try {
    response = await fetch(path, {
      method,
      credentials: 'same-origin',
      cache: 'no-store',
      headers: {
        'Content-Type': 'application/json',
        'X-CSRFToken': csrfToken(),
        ...(idempotencyKey ? { 'Idempotency-Key': idempotencyKey } : {}),
        ...(expectedAccount ? { 'X-Expected-Account': encodeURIComponent(expectedAccount) } : {}),
      },
      ...(body === undefined ? {} : { body: JSON.stringify(body) }),
    });
  } catch {
    throw new ApiError('Нет связи с сервисом. Проверьте подключение и повторите действие.', 0);
  }
  if (!response.ok) {
    if (path === '/api/v1/goal' && response.status === 409) {
      const conflict: unknown = await response.json().catch(() => null);
      const code =
        typeof conflict === 'object' &&
        conflict !== null &&
        'code' in conflict &&
        typeof conflict.code === 'string'
          ? conflict.code
          : null;
      throw new ApiError(
        code === 'stale_estimate'
          ? 'Условия оценки обновились. Рассчитайте план заново.'
          : 'Не удалось сохранить план с этими параметрами. Рассчитайте его заново.',
        409,
        code,
      );
    }
    const messages: Record<number, string> = {
      401:
        path === '/api/auth/login'
          ? 'Проверьте имя пользователя и пароль.'
          : 'Сессия завершилась. Войдите снова.',
      403: 'Действие отклонено. Обновите страницу и проверьте вход.',
      422: 'Проверьте суммы и сроки плана.',
      429: 'Слишком много попыток входа. Повторите позже.',
    };
    throw new ApiError(
      messages[response.status] ?? 'Сервис временно недоступен. Повторите действие.',
      response.status,
    );
  }
  return (await response.json()) as T;
}
async function onboardingRequest<T>(action: 'budget' | 'preview', body: unknown) {
  if (!csrfToken()) await api.session();
  return request<T>(`/api/v1/onboarding/${action}`, body);
}
export const api = {
  session: () => request<Session>('/api/auth/session'),
  login: (username: string, password: string) =>
    request<service['schemas']['SignedInSession']>('/api/auth/login', {
      username,
      password,
    } satisfies LoginInput),
  logout: () => request<service['schemas']['AnonymousSession']>('/api/auth/logout', {}),
  goal: (expectedAccount: string) =>
    request<GoalState>('/api/v1/goal', undefined, { expectedAccount }),
  saveGoal: (goal: GoalSaveInput, idempotencyKey: string, expectedAccount: string) =>
    request<SavedPlan>('/api/v1/goal', goal, { method: 'PUT', idempotencyKey, expectedAccount }),
  budget: (input: OnboardingBudgetInput) => onboardingRequest<OnboardingBudget>('budget', input),
  preview: (input: OnboardingPreviewInput) =>
    onboardingRequest<OnboardingPreview>('preview', input),
};
