import { CalendarIcon, CalendarRange, Sparkles } from "lucide-react";
import { useState } from "react";
import { useFormatter, useTranslations } from "use-intl";

import { Button } from "@/components/ui/button";
import { Calendar } from "@/components/ui/calendar";
import { Label } from "@/components/ui/label";
import {
  Popover,
  PopoverContent,
  PopoverTrigger,
} from "@/components/ui/popover";

function isoDaysAgo(days: number): string {
  const date = new Date();
  date.setUTCDate(date.getUTCDate() - days);
  return date.toISOString().slice(0, 10);
}

interface ReportDatePickerProps {
  id: string;
  value: string;
  onChange: (value: string) => void;
}

function ReportDatePicker({ id, value, onChange }: ReportDatePickerProps) {
  const [open, setOpen] = useState(false);
  const format = useFormatter();
  // Report dates are YYYY-MM-DD. Keep the calendar and serialization in UTC.
  const selected = new Date(value);

  return (
    <Popover open={open} onOpenChange={setOpen}>
      <PopoverTrigger
        render={
          <Button
            id={id}
            variant="outline"
            className="w-full justify-between px-2 font-normal"
          />
        }
      >
        {format.dateTime(selected, { dateStyle: "medium", timeZone: "UTC" })}
        <CalendarIcon className="text-muted-foreground" />
      </PopoverTrigger>
      <PopoverContent align="start" className="w-auto p-0">
        <Calendar
          mode="single"
          required
          autoFocus
          timeZone="UTC"
          selected={selected}
          defaultMonth={selected}
          onSelect={(day) => {
            onChange(day.toISOString().slice(0, 10));
            setOpen(false);
          }}
        />
      </PopoverContent>
    </Popover>
  );
}

export function useReportDates() {
  const [startDate, setStartDate] = useState(() => isoDaysAgo(7));
  const [endDate, setEndDate] = useState(() => isoDaysAgo(0));
  return { startDate, setStartDate, endDate, setEndDate };
}

interface ReportControlsProps {
  dates: ReturnType<typeof useReportDates>;
  scope: "report" | "ws";
  generating: boolean;
  disabled: boolean;
  onGenerate: () => void;
}

export default function ReportControls({
  dates,
  scope,
  generating,
  disabled,
  onGenerate,
}: ReportControlsProps) {
  const t = useTranslations("devFlow");
  const workspace = scope === "ws";
  return (
    <div className="@container">
      <div className="grid grid-cols-1 items-end gap-3 @[18rem]:grid-cols-2 @[36rem]:grid-cols-[10rem_10rem_1fr]">
        <div className="flex min-w-0 flex-col gap-1.5">
          <Label htmlFor={scope + "-start"}>
            {workspace ? t("workspaces.startDate") : t("reports.startDate")}
          </Label>
          <ReportDatePicker
            id={scope + "-start"}
            value={dates.startDate}
            onChange={dates.setStartDate}
          />
        </div>
        <div className="flex min-w-0 flex-col gap-1.5">
          <Label htmlFor={scope + "-end"}>
            {workspace ? t("workspaces.endDate") : t("reports.endDate")}
          </Label>
          <ReportDatePicker
            id={scope + "-end"}
            value={dates.endDate}
            onChange={dates.setEndDate}
          />
        </div>
        <Button
          className="col-span-full h-auto min-h-9 whitespace-normal @[36rem]:col-auto @[36rem]:justify-self-end"
          onClick={onGenerate}
          disabled={generating || disabled}
        >
          {generating ? (
            <Sparkles className="animate-pulse" />
          ) : (
            <CalendarRange />
          )}
          {workspace
            ? generating
              ? t("workspaces.generating")
              : t("workspaces.generateReport")
            : generating
              ? t("reports.generating")
              : t("reports.generate")}
        </Button>
      </div>
    </div>
  );
}
