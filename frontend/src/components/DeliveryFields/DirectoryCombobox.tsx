import { useEffect, useId, useRef, useState } from 'react';
import css from './DeliveryFields.module.css';

export type DirectoryOption = { id: string; label: string };

export default function DirectoryCombobox({
  label,
  placeholder,
  value,
  maxLength,
  options,
  selected,
  onChange,
  onSelect,
}: {
  label: string;
  placeholder: string;
  value: string;
  maxLength: number;
  options: DirectoryOption[];
  selected: DirectoryOption | null;
  onChange: (value: string) => void;
  onSelect: (option: DirectoryOption) => void;
}) {
  const id = useId();
  const input = useRef<HTMLInputElement>(null);
  const activeOption = useRef<HTMLLIElement>(null);
  const [open, setOpen] = useState(false);
  const [activeIndex, setActiveIndex] = useState(-1);
  const [limit, setLimit] = useState(50);
  useEffect(() => {
    setLimit(50);
    setActiveIndex(-1);
  }, [value]);
  const expanded = open && options.length > 0;
  const active = expanded ? options[activeIndex] : undefined;

  useEffect(() => {
    input.current?.setCustomValidity(
      value.trim() && !selected ? 'Оберіть значення зі списку довідника.' : ''
    );
  }, [selected, value]);

  useEffect(() => {
    activeOption.current?.scrollIntoView({ block: 'nearest' });
  }, [active]);

  function close() {
    setOpen(false);
    setActiveIndex(-1);
  }

  function choose(option: DirectoryOption) {
    onSelect(option);
    close();
  }

  return (
    <div className={css.picker}>
      <label htmlFor={id}>{label}</label>
      <input
        ref={input}
        id={id}
        role="combobox"
        aria-autocomplete="list"
        aria-expanded={expanded}
        aria-controls={`${id}-options`}
        aria-activedescendant={active ? `${id}-option-${activeIndex}` : undefined}
        autoComplete="off"
        maxLength={maxLength}
        placeholder={placeholder}
        required
        value={value}
        onFocus={() => setOpen(true)}
        onClick={() => setOpen(true)}
        onBlur={close}
        onChange={event => {
          setOpen(true);
          setActiveIndex(-1);
          onChange(event.target.value);
        }}
        onKeyDown={event => {
          if (event.key === 'Escape' && open) {
            event.preventDefault();
            event.stopPropagation();
            close();
          } else if (event.key === 'Enter' && expanded && active) {
            event.preventDefault();
            choose(active);
          } else if (event.key === 'ArrowDown' || event.key === 'ArrowUp') {
            event.preventDefault();
            setOpen(true);
            if (!options.length) return;
            const delta = event.key === 'ArrowDown' ? 1 : -1;
            setActiveIndex(index => index < 0
              ? (delta === 1 ? 0 : options.length - 1)
              : (index + delta + options.length) % options.length
            );
          }
        }}
      />
      <ul onScroll={event => {
        const list = event.currentTarget;
        if (list.scrollHeight - list.scrollTop - list.clientHeight < 100 && limit < options.length)
          setLimit(n => n + 50);
      }} id={`${id}-options`} role="listbox" aria-label={label} hidden={!expanded} className={css.options}>
        {expanded && options.slice(0, Math.max(limit, activeIndex + 1)).map((option, index) => (
          <li
            key={option.id}
            ref={index === activeIndex ? activeOption : null}
            id={`${id}-option-${index}`}
            role="option"
            aria-selected={option.id === selected?.id}
            data-active={index === activeIndex}
            onMouseDown={event => event.preventDefault()}
            onClick={() => choose(option)}
          >
            {option.label}
          </li>
        ))}
      </ul>
    </div>
  );
}
