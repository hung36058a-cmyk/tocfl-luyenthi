import { useStudyBook } from "@/lib/use-study-book";
import Link from "next/link";
import { estimate } from "@tocfl-cat/cat-engine";
import { MIN_TAG_N, SECTIONS, tagRows } from "@/lib/dashboard";
import { confidence, SECTION_LABEL, tagLabel } from "@/lib/display";
import { FORM_SECTION_SIZE } from "@/lib/form-order";
import { bandOf } from "@/lib/score";
import type { SessionRecord } from "@/lib/store";
import { AnswerStatus } from "./answer-status";
import { TechnicalDetails } from "./score-line";
import { buttonVariants } from "./ui/button";
import { Card } from "./ui/card";

export function ExamResult({ record, heading }: { record: SessionRecord; heading: React.Ref<HTMLHeadingElement> }) {
  const { book } = useStudyBook();
  const notes = book.exams.find(group => group.id === record.id);
  const { state } = record;
  const form = state.config.form_id;
  const { theta, se, perTag } = estimate(state);
  const { band } = bandOf(theta);
  const items = new Map(state.bank.map((item) => [item.id, item]));
  const skills = tagRows(perTag).filter((tag) => tag.n >= MIN_TAG_N);
  const best = skills[0];
  const weakest = skills.at(-1);
  const hasMistakes = state.responses.some((response) => !response.correct);

  return (
    <div className="space-y-4">
      <Card className="space-y-3">
        <h1 ref={heading} tabIndex={-1}>{form ? `Kết quả đề ${form}` : "Kết quả bài thi"}</h1>
        <p className="text-muted-foreground">Trình độ ước tính</p>
        <p className="font-heading text-[1.875rem] font-semibold text-primary">Band {band}</p>
        <p>{confidence(se)} · Đã trả lời {state.responses.length} câu</p>
      </Card>
      <div className="grid grid-cols-2 gap-3">
        {SECTIONS.map((section) => {
          const responses = state.responses.filter((response) => items.get(response.itemId)?.section === section);
          const correct = responses.filter((response) => response.correct).length;
          return (
            <Card key={section} className="space-y-2">
              <h2>{SECTION_LABEL[section]}</h2>
              {form || responses.length ? (
                <>
                  <p className="flex flex-wrap items-center gap-2"><AnswerStatus correct /> {correct}/{form ? FORM_SECTION_SIZE : responses.length}</p>
                  <p className="flex flex-wrap items-center gap-2"><AnswerStatus correct={false} /> {responses.length - correct}</p>
                </>
              ) : <p className="text-muted-foreground">Chưa làm câu nào</p>}
            </Card>
          );
        })}
      </div>
      <Card className="space-y-2">
        <h2>Kỹ năng</h2>
        {best ? <p>Bạn làm tốt nhất ở <strong>{tagLabel(best.tag)}</strong>.</p> : <p className="text-muted-foreground">Hãy làm thêm câu hỏi để nhận ra kỹ năng mạnh và kỹ năng cần luyện thêm.</p>}
        {weakest && weakest !== best && <p>Bạn có thể luyện thêm <strong>{tagLabel(weakest.tag)}</strong>.</p>}
      </Card>
      <TechnicalDetails theta={theta} se={se} />
      <div className="flex flex-wrap gap-2">
        {notes && <Link href={`/vocab?session=${record.id}`} className={buttonVariants({variant:"outline"})}>Câu đã đánh dấu ({notes.marks.length})</Link>}
        <Link href={`/history?id=${record.id}&cau=sai#danh-sach-cau`} className={buttonVariants({ variant: hasMistakes ? "default" : "outline" })}>Xem lại câu sai</Link>
        <Link href="/" className={buttonVariants({ variant: hasMistakes ? "outline" : "default" })}>Về tổng quan</Link>
      </div>
    </div>
  );
}
