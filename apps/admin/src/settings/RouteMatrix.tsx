import { SegmentedControl, Switch } from '@barff/ui';
import { useState } from 'react';

export interface RouteColumn {
  key: string;
  label: string;
}

/**
 * B36: hodisa × qabul qiluvchi kalitlari — telefonbop (jadval o'rniga). Tepada qabul qiluvchi
 * tanlanadi (guruh yoki hodim turi), ostida shu qabul qiluvchi uchun hodisalar ro'yxati — har
 * birining o'ngida bitta kalit. 360px da ham to'liq ko'rinadi, gorizontal siljish yo'q.
 * `value` undefined — bu juftlik sozlanmaydi (qator ko'rsatilmaydi).
 */
export function RouteMatrix<E extends string>({
  events,
  columns,
  eventLabel,
  value,
  onChange,
  'aria-label': ariaLabel,
}: {
  events: readonly E[];
  columns: readonly RouteColumn[];
  eventLabel: (event: E) => string;
  value: (event: E, column: string) => boolean | undefined;
  onChange: (event: E, column: string, enabled: boolean) => void;
  'aria-label': string;
}) {
  const [column, setColumn] = useState(columns[0]?.key ?? '');
  const current = columns.find((c) => c.key === column) ?? columns[0];
  const rows = current ? events.filter((e) => value(e, current.key) !== undefined) : [];
  return (
    <div className="flex flex-col gap-3">
      <SegmentedControl
        aria-label={ariaLabel}
        fullWidth
        items={columns.map((c) => ({ value: c.key, label: c.label }))}
        value={current?.key ?? ''}
        onValueChange={setColumn}
      />
      {current ? (
        <ul className="flex flex-col divide-y divide-border/70 overflow-hidden rounded-md border border-border/70">
          {rows.map((event) => (
            <li key={event}>
              <label className="flex min-h-12 cursor-pointer items-center gap-3 px-3 py-1.5">
                <span className="min-w-0 flex-1 text-sm text-1">{eventLabel(event)}</span>
                <Switch
                  aria-label={`${eventLabel(event)} — ${current.label}`}
                  checked={value(event, current.key) ?? false}
                  onCheckedChange={(v) => {
                    onChange(event, current.key, v);
                  }}
                />
              </label>
            </li>
          ))}
        </ul>
      ) : null}
    </div>
  );
}
