"use client";

import { Label } from "@/components/ui/label";

interface TimePickerProps {
  jamBuka: string;
  jamTutup: string;
  biayaLuarJam: number;
  value: { start: string; end: string };
  onChange: (value: { start: string; end: string }) => void;
}

export function TimePicker({ jamBuka, jamTutup, biayaLuarJam, value, onChange }: TimePickerProps) {
  // Generate opsi jam dari 00:00 sampai 23:30
  const hours = Array.from({ length: 24 }).map((_, i) => String(i).padStart(2, "0"));
  const minutes = ["00", "30"];

  const timeOptions: string[] = [];
  for (const h of hours) {
    for (const m of minutes) {
      timeOptions.push(`${h}:${m}`);
    }
  }

  const isOutside = (t: string) => t < jamBuka || t >= jamTutup;

  return (
    <div className="bg-card space-y-4 rounded-lg border p-4">
      <h3 className="font-semibold">Pilih Jam (WIB)</h3>
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
        {/* JAM MULAI */}
        <div className="space-y-2">
          <Label>Jam Mulai</Label>
          <select
            className="border-input bg-background h-10 w-full rounded-md border px-3"
            value={value.start}
            onChange={(e) => onChange({ ...value, start: e.target.value })}
          >
            {timeOptions.map((t) => (
              <option key={`start-${t}`} value={t}>
                {t} {isOutside(t) ? `(Luar Jam +Rp ${biayaLuarJam.toLocaleString("id-ID")})` : ""}
              </option>
            ))}
          </select>
          {isOutside(value.start) && biayaLuarJam > 0 && (
            <p className="text-xs text-amber-600">
              + Biaya luar jam: Rp {biayaLuarJam.toLocaleString("id-ID")}
            </p>
          )}
        </div>

        {/* JAM SELESAI */}
        <div className="space-y-2">
          <Label>Jam Selesai</Label>
          <select
            className="border-input bg-background h-10 w-full rounded-md border px-3"
            value={value.end}
            onChange={(e) => onChange({ ...value, end: e.target.value })}
          >
            {timeOptions.map((t) => (
              <option key={`end-${t}`} value={t}>
                {t} {isOutside(t) ? `(Luar Jam +Rp ${biayaLuarJam.toLocaleString("id-ID")})` : ""}
              </option>
            ))}
          </select>
          {isOutside(value.end) && biayaLuarJam > 0 && (
            <p className="text-xs text-amber-600">
              + Biaya luar jam: Rp {biayaLuarJam.toLocaleString("id-ID")}
            </p>
          )}
          {/* INFO: Jika jam selesai lebih kecil, beri tahu user bahwa ini lanjut hari besok */}
          {value.end <= value.start && (
            <p className="text-xs font-medium text-blue-600">
              *Jam selesai lebih awal, dihitung lanjut ke hari berikutnya.
            </p>
          )}
        </div>
      </div>
    </div>
  );
}
