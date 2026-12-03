"use client";

import * as Select from "@radix-ui/react-select";
import { Check, ChevronDown, ChevronUp } from "lucide-react";
import { Children, isValidElement, useCallback, useState, type ReactNode } from "react";

type Option = { value?: string | number; disabled?: boolean; children?: ReactNode };

type GlassSelectProps = {
  children: ReactNode;
  id?: string;
  name?: string;
  className?: string;
  value?: string | number | null;
  defaultValue?: string | number;
  disabled?: boolean;
  required?: boolean;
  "aria-label"?: string;
  iconOnly?: boolean;
  onValueChange?: (value: string) => void;
};

/**
 * A themeable, keyboard-accessible replacement for single-value native selects.
 * Radix retains a native form control for form submission, validation and reset.
 * Keep the original option values (including the empty, "all" filter value).
 */
export function GlassSelect({
  children,
  id,
  name,
  className = "field",
  value,
  defaultValue,
  disabled,
  required,
  "aria-label": ariaLabel,
  iconOnly,
  onValueChange,
}: GlassSelectProps) {
  const options = Children.toArray(children).flatMap((child) => {
    if (!isValidElement<Option>(child) || child.type !== "option") return [];
    const label = Children.toArray(child.props.children).join("").trim();
    return [
      {
        value: String(child.props.value ?? label),
        label,
        disabled: child.props.disabled,
      },
    ];
  });
  const [local, setLocal] = useState(() => String(defaultValue ?? options[0]?.value ?? ""));
  const [portalContainer, setPortalContainer] = useState<HTMLDialogElement | null>(null);
  const bindTrigger = useCallback((element: HTMLButtonElement | null) => {
    setPortalContainer(element?.closest("dialog") ?? null);
  }, []);
  const selected = value === undefined ? local : String(value ?? "");
  const selectedLabel = options.find((option) => option.value === selected)?.label;
  const emptyLabel = options.find((option) => option.value === "")?.label ?? "Select…";

  return (
    <Select.Root
      name={name}
      value={selected}
      disabled={disabled || options.length === 0}
      required={required}
      onValueChange={(next) => {
        if (value === undefined) setLocal(next);
        onValueChange?.(next);
      }}
    >
      <Select.Trigger
        ref={bindTrigger}
        id={id}
        aria-label={ariaLabel}
        className={`glass-select-trigger ${className}`}
      >
        <span className={iconOnly ? "sr-only" : "glass-select-value"}>
          <Select.Value placeholder={emptyLabel}>{selectedLabel ?? "Select…"}</Select.Value>
        </span>
        <Select.Icon className="glass-select-icon">
          <ChevronDown size={15} />
        </Select.Icon>
      </Select.Trigger>
      <Select.Portal container={portalContainer ?? undefined}>
        <Select.Content
          className="glass-menu"
          position="popper"
          align="start"
          sideOffset={6}
          collisionPadding={12}
        >
          <Select.ScrollUpButton className="glass-select-scroll">
            <ChevronUp size={15} />
          </Select.ScrollUpButton>
          <Select.Viewport className="glass-select-viewport">
            {options.map((option) => (
              <Select.Item
                key={option.value}
                value={option.value}
                disabled={option.disabled}
                textValue={option.label}
                className="glass-select-option"
                data-value={option.value}
              >
                <Select.ItemText>{option.label}</Select.ItemText>
                <Select.ItemIndicator className="glass-select-indicator">
                  <Check size={15} />
                </Select.ItemIndicator>
              </Select.Item>
            ))}
          </Select.Viewport>
          <Select.ScrollDownButton className="glass-select-scroll">
            <ChevronDown size={15} />
          </Select.ScrollDownButton>
        </Select.Content>
      </Select.Portal>
    </Select.Root>
  );
}
