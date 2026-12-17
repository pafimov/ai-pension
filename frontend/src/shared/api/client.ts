import type { components } from './schema';
export type Goal = components['schemas']['GoalOutput'];
export type GoalInput = components['schemas']['GoalInput'];
export type GoalPage = components['schemas']['GoalPage'];
type OnboardingBudgetInput = components['schemas']['OnboardingBudgetInput'];
type OnboardingBudget = components['schemas']['OnboardingBudget'];
type OnboardingPreviewInput = components['schemas']['OnboardingPreviewInput'];
export type OnboardingPreview = components['schemas']['OnboardingPreview'];
export interface Session {
  user: { username: string } | null;
}
export class ApiError extends Error {
  readonly status: number;

  constructor(message: string, status: number) {
    super(message);
    this.name = 'ApiError';
    this.status = status;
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
  }: {
    idempotencyKey?: string | undefined;
    expectedAccount?: string | undefined;
  } = {},
): Promise<T> {
  let response: Response;
  try {
    response = await fetch(path, {
      method: body === undefined ? 'GET' : 'POST',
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
    const messages: Record<number, string> = {
      401:
        path === '/api/auth/login'
          ? 'Проверьте имя пользователя и пароль.'
          : 'Сессия завершилась. Войдите снова.',
      403: 'Действие отклонено. Обновите страницу и проверьте вход.',
      404: 'Цель не найдена.',
      409:
        path === '/api/v1/goals'
          ? 'Не удалось сохранить изменённые параметры. Проверьте уже сохранённые цели.'
          : 'Дата цели устарела. Создайте новый черновик.',
      422: 'Проверьте поля: суммы с точностью до копейки, сроки и ограничения риска.',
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
    request<Session>('/api/auth/login', { username, password }),
  logout: () => request<Session>('/api/auth/logout', {}),
  goals: (offset = 0, expectedAccount?: string) =>
    request<GoalPage>(`/api/v1/goals?offset=${String(offset)}`, undefined, { expectedAccount }),
  saveGoal: (goal: GoalInput, idempotencyKey?: string, expectedAccount?: string) =>
    request<Goal>('/api/v1/goals', goal, { idempotencyKey, expectedAccount }),
  confirm: (id: string, expectedAccount?: string) =>
    request<Goal>(`/api/v1/goals/${id}/confirm`, { confirmed: true }, { expectedAccount }),
  budget: (input: OnboardingBudgetInput) => onboardingRequest<OnboardingBudget>('budget', input),
  preview: (input: OnboardingPreviewInput) =>
    onboardingRequest<OnboardingPreview>('preview', input),
};
