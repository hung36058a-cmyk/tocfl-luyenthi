import { CircleCheck, CircleX } from "lucide-react";

export function AnswerStatus({ correct }: { correct: boolean }) {
  const Icon = correct ? CircleCheck : CircleX;
  return (
    <span className={`inline-flex items-center gap-2 font-semibold ${correct ? "text-success" : "text-destructive"}`}>
      <Icon size={20} strokeWidth={1.75} aria-hidden />
      {correct ? "Đúng" : "Sai"}
    </span>
  );
}
