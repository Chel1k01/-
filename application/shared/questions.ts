export const questionLimits = { name: 70, phone: 24, question: 1500, note: 1000 } as const;

export const questionStatuses = {
  NEW: "Новый",
  IN_PROGRESS: "В работе",
  CLOSED: "Закрыт"
} as const;

export type QuestionStatus = keyof typeof questionStatuses;

export type CustomerQuestion = {
  id: number;
  name: string;
  phone: string;
  question: string;
  status: QuestionStatus;
  note: string;
  version: number;
  createdAt: string;
};

export type CustomerQuestionPage = { entries: CustomerQuestion[]; nextBefore: number | null };
