import { useEffect, useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import {
  DELIVERY_CARRIERS,
  DELIVERY_TYPE_LABELS,
  type DeliveryCarrier,
  type DeliveryType,
} from '@/constants/delivery';
import { http } from '@/services/http';
import type { PaymentPayload } from '@/types/store';
import DirectoryCombobox, { type DirectoryOption } from './DirectoryCombobox';
import css from './DeliveryFields.module.css';

export type DeliverySelection = {
  city: DirectoryOption | null;
  point: DirectoryOption | null;
  manual: boolean;
};

export const initialDeliverySelection: DeliverySelection = {
  city: null,
  point: null,
  manual: false,
};

function useDebounced(value: string) {
  const [debounced, setDebounced] = useState(value);
  useEffect(() => {
    const timer = setTimeout(() => setDebounced(value), 350);
    return () => clearTimeout(timer);
  }, [value]);
  return debounced;
}

export default function DeliveryFields({
  form,
  onChange,
  selection,
  onSelectionChange,
  disabled,
}: {
  form: PaymentPayload;
  onChange: (value: PaymentPayload) => void;
  selection: DeliverySelection;
  onSelectionChange: (value: DeliverySelection) => void;
  disabled: boolean;
}) {
  const carrier = form.deliveryCarrier ?? 'nova_poshta';
  const type = form.deliveryType ?? 'branch';
  const { city, point, manual } = selection;
  const cityText = form.city.trim();
  const pointText = point ? '' : form.address.trim().slice(0, 120);
  const cityQuery = useDebounced(cityText);
  const pointQuery = useDebounced(pointText);
  const courier = type === 'courier';
  const pointLabel = type === 'locker' ? 'Поштомат' : 'Відділення';
  const carrierInfo = DELIVERY_CARRIERS.find(option => option.id === carrier);
  const status = useQuery({
    queryKey: ['delivery-status'],
    queryFn: async ({ signal }) =>
      (await http.get<Record<DeliveryCarrier, { configured: boolean }>>('/delivery/status', { signal })).data,
    retry: false,
    staleTime: 60_000,
  });
  const configured = status.data?.[carrier]?.configured === true;
  const lookup = configured && !manual && !courier;
  const searchCities = lookup && !city && cityText.length >= 2;
  const cities = useQuery({
    queryKey: ['delivery-cities', carrier, cityQuery],
    queryFn: async ({ signal }) =>
      (await http.get<DirectoryOption[]>('/delivery/cities', { signal, params: { carrier, q: cityQuery } })).data,
    enabled: searchCities && cityText === cityQuery,
    retry: false,
    staleTime: 300_000,
  });
  const points = useQuery({
    queryKey: ['delivery-points', carrier, type, city?.id, city?.regionRef, pointQuery],
    queryFn: async ({ signal }) =>
      (await http.get<DirectoryOption[]>('/delivery/points', {
        signal,
        params: { carrier, type, cityRef: city?.id, regionRef: city?.regionRef, q: pointQuery },
      })).data,
    enabled: lookup && Boolean(city) && pointText === pointQuery,
    retry: false,
    staleTime: 300_000,
  });

  const cityOptions = cityText === cityQuery ? cities.data ?? [] : [];
  const pointOptions = pointText === pointQuery ? points.data ?? [] : [];
  const selectedCityOption = city ? [city] : cityOptions;

  let searchStatus = '';
  if (!courier && !manual) {
    if (status.isPending) {
      searchStatus = 'Перевіряємо доступність довідника…';
    } else if (!configured) {
      searchStatus = status.isError
        ? 'Не вдалося перевірити довідник. Вкажіть адресу вручну.'
        : 'Для цього перевізника доступне ручне введення адреси.';
    } else if (city && !point) {
      if (pointText !== pointQuery || points.isFetching) {
        searchStatus = 'Шукаємо пункти отримання…';
      } else if (points.isError) {
        searchStatus = 'Не вдалося завантажити пункти отримання. Можна ввести адресу вручну.';
      } else if (points.isSuccess && !pointOptions.length) {
        searchStatus = 'Пунктів отримання не знайдено. Змініть пошук або введіть адресу вручну.';
      }
    } else if (searchCities) {
      if (cityText !== cityQuery || cities.isFetching) {
        searchStatus = 'Шукаємо населені пункти…';
      } else if (cities.isError) {
        searchStatus = 'Не вдалося завантажити населені пункти. Можна ввести адресу вручну.';
      } else if (cities.isSuccess && !cityOptions.length) {
        searchStatus = 'Населений пункт не знайдено. Уточніть назву або введіть адресу вручну.';
      }
    }
  }

  return (
    <fieldset className={css.fields} disabled={disabled}>
      <legend>Доставка</legend>

      <div className={css.row}>
        <label>
          Перевізник
          <select value={carrier} onChange={event => {
            const next = event.target.value as DeliveryCarrier;
            onSelectionChange(initialDeliverySelection);
            onChange({
              ...form,
              deliveryCarrier: next,
              deliveryType: next === 'ukrposhta' && type === 'locker' ? 'branch' : type,
              city: city ? city.label.split(',')[0] : form.city,
              address: '',
            });
          }}>
            {DELIVERY_CARRIERS.map(option => (
              <option key={option.id} value={option.id}>{option.name}</option>
            ))}
          </select>
        </label>
        <label>
          Як отримати
          <select value={type} onChange={event => {
            onSelectionChange({ ...selection, point: null });
            onChange({ ...form, deliveryType: event.target.value as DeliveryType, address: '' });
          }}>
            {Object.entries(DELIVERY_TYPE_LABELS)
              .filter(([key]) => carrier !== 'ukrposhta' || key !== 'locker')
              .map(([key, label]) => <option key={key} value={key}>{label}</option>)}
          </select>
        </label>
      </div>

      {lookup ? (
        <>
          <DirectoryCombobox
            label="Населений пункт"
            placeholder="Введіть щонайменше 2 літери"
            value={form.city}
            maxLength={120}
            selected={city}
            options={selectedCityOption}
            onChange={value => {
              onSelectionChange({ ...selection, city: null, point: null });
              onChange({ ...form, city: value, address: '' });
            }}
            onSelect={option => {
              if (city?.id === option.id) return;
              onSelectionChange({ ...selection, city: option, point: null });
              onChange({ ...form, city: option.label.slice(0, 120), address: '' });
            }}
          />
          {city && (
            <DirectoryCombobox
              label={pointLabel}
              placeholder="Введіть номер або вулицю"
              value={form.address}
              maxLength={300}
              selected={point}
              options={point && !pointOptions.some(option => option.id === point.id)
                ? [point, ...pointOptions]
                : pointOptions}
              onChange={value => {
                onSelectionChange({ ...selection, point: null });
                onChange({ ...form, address: value });
              }}
              onSelect={option => {
                onSelectionChange({ ...selection, point: option });
                onChange({ ...form, address: option.label.slice(0, 300) });
              }}
            />
          )}
        </>
      ) : (
        <>
          <label>
            Населений пункт
            <input
              value={form.city}
              required
              maxLength={120}
              autoComplete="address-level2"
              placeholder="Місто або село"
              onChange={event => {
                onSelectionChange({ ...selection, city: null, point: null });
                onChange({ ...form, city: event.target.value });
              }}
            />
          </label>
          <label>
            {courier ? 'Адреса для кур’єра' : pointLabel}
            <input
              required
              maxLength={300}
              value={form.address}
              autoComplete={courier ? 'street-address' : 'off'}
              placeholder={courier ? 'Вулиця, будинок, квартира (за наявності)' : type === 'locker' ? 'Номер та адреса поштомата' : carrierInfo?.hint}
              onChange={event => {
                if (!courier && !configured && !manual) {
                  onSelectionChange({ ...selection, point: null, manual: true });
                }
                onChange({ ...form, address: event.target.value });
              }}
            />
          </label>
        </>
      )}

      <div className={css.help}>
        <p role="status">{searchStatus || 'Вартість доставки уточнимо під час підтвердження замовлення.'}</p>
        {configured && !courier && (
          <button type="button" className={css.toggle} onClick={() => {
            onSelectionChange({ ...selection, point: null, manual: !manual });
            if (manual) onChange({ ...form, address: '' });
          }}>
            {manual ? 'Обрати з довідника' : 'Ввести адресу вручну'}
          </button>
        )}
      </div>
    </fieldset>
  );
}
