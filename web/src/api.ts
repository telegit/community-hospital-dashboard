export const statuses = {
  active: "Active",
  follow_up: "Follow-up",
  inactive: "Inactive",
} as const;
export const bloodTypes = [
  "A+",
  "A-",
  "B+",
  "B-",
  "AB+",
  "AB-",
  "O+",
  "O-",
] as const;
export type Status = keyof typeof statuses;
export type BloodType = (typeof bloodTypes)[number];
export type PatientData = {
  first_name: string;
  last_name: string;
  dob: string;
  email: string | null;
  phone: string | null;
  address: string | null;
  last_visit: string | null;
  status: Status;
  blood_type: BloodType | null;
  allergies: string | null;
  conditions: string | null;
};
export type Patient = PatientData & { id: number; age: number };
export type PatientPage = {
  items: Pick<
    Patient,
    "id" | "first_name" | "last_name" | "age" | "last_visit" | "status"
  >[];
  total: number;
  page: number;
  page_size: number;
};
export type Note = { id: number; recorded_at: string; content: string };
export type PatientStats = {
  total: number;
  active: number;
  follow_up: number;
  inactive: number;
};
export type Summary = {
  summary: string;
  note_count: number;
  excerpts_included: number;
};
type ValidationIssue = { loc: (string | number)[]; msg: string };

export class ApiError extends Error {
  constructor(
    message: string,
    public status: number,
    public fields: Record<string, string> = {},
  ) {
    super(message);
  }
}

export async function api<T>(path: string, options?: RequestInit): Promise<T> {
  let response: Response;
  try {
    response = await fetch("/api" + path, {
      ...options,
      headers: options?.body
        ? { "Content-Type": "application/json", ...options.headers }
        : options?.headers,
    });
  } catch (error) {
    if (options?.signal?.aborted) throw error;
    throw new ApiError(
      "Could not reach the dashboard API. Check your connection and try again.",
      0,
    );
  }
  if (!response.ok) {
    const payload = await response.json().catch(() => null);
    const detail = payload?.detail;
    if (Array.isArray(detail)) {
      const fields = Object.fromEntries(
        (detail as ValidationIssue[])
          .filter((x) => x.loc.length > 1)
          .map((x) => [
            String(x.loc.at(-1)),
            x.msg.replace(/^Value error, /, ""),
          ]),
      );
      throw new ApiError(
        "Check the information you entered and try again.",
        response.status,
        fields,
      );
    }
    throw new ApiError(
      typeof detail === "string"
        ? detail
        : "The request failed. Please try again.",
      response.status,
    );
  }
  if (response.status === 204) return undefined as T;
  return response.json();
}
