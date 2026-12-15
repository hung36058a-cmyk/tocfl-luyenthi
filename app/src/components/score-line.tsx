import { confidence } from "@/lib/display";
import { Details } from "./ui/details";

export function ScoreLine({ s }: { s: { band: string; se: number } }) {
  return <span data-testid="score">Band {s.band} · {confidence(s.se)}</span>;
}

export function TechnicalDetails({ theta, se, children }: { theta: number; se: number; children?: React.ReactNode }) {
  return (
    <Details>
      <p>θ (EAP) ± SE = {theta.toFixed(2)} ± {se.toFixed(2)}</p>
      <p>Tham số IRT đang ở mức khởi đầu (cold start), chưa được hiệu chuẩn bằng dữ liệu thực tế.</p>
      {children}
    </Details>
  );
}
