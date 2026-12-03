"use client";
import type { CustomValues, FieldView } from "@/lib/custom-crm";

export default function CustomFields({
  fields,
  values,
  onChange,
  prefix,
  enforceRequired = true,
}: {
  fields: FieldView[];
  values: CustomValues;
  onChange: (values: CustomValues) => void;
  prefix: string;
  enforceRequired?: boolean;
}) {
  if (!fields.length) return null;
  const change = (id: string, value: CustomValues[string]) => onChange({ ...values, [id]: value });
  return (
    <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
      {fields.map((f) => {
        const id = prefix + "-" + f.id,
          value = values[f.id],
          required = f.required && enforceRequired;
        return (
          <div key={f.id} className="min-w-0">
            <label className="label" htmlFor={id}>
              {f.label}
              {f.required ? " *" : ""}
            </label>
            {f.type === "SELECT" ? (
              <select
                id={id}
                className="field"
                required={required}
                value={String(value ?? "")}
                onChange={(e) => change(f.id, e.target.value || null)}
              >
                <option value="">Select...</option>
                {f.options.map((o) => (
                  <option key={o}>{o}</option>
                ))}
              </select>
            ) : f.type === "CHECKBOX" ? (
              <select
                id={id}
                className="field"
                required={required}
                value={value === true ? "true" : value === false ? "false" : ""}
                onChange={(e) =>
                  change(f.id, e.target.value === "" ? null : e.target.value === "true")
                }
              >
                <option value="">Not set</option>
                <option value="true">Yes</option>
                <option value="false">No</option>
              </select>
            ) : (
              <input
                id={id}
                className="field"
                required={required}
                type={
                  f.type === "DATE"
                    ? "date"
                    : f.type === "NUMBER" || f.type === "CURRENCY"
                      ? "number"
                      : "text"
                }
                step={f.type === "CURRENCY" ? "0.01" : "any"}
                maxLength={2000}
                value={String(value ?? "")}
                onChange={(e) =>
                  change(
                    f.id,
                    e.target.value === ""
                      ? null
                      : f.type === "NUMBER" || f.type === "CURRENCY"
                        ? Number(e.target.value)
                        : e.target.value,
                  )
                }
              />
            )}
          </div>
        );
      })}
    </div>
  );
}
