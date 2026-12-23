'use server';

import { redirect } from 'next/navigation';
import { refresh } from 'next/cache';
import { backend } from '../../../lib/backend';
import type { Driver } from '../../../lib/drivers';
import { currentUser } from '../../../lib/session';

export type FieldErrors = Partial<
  Record<'fullName' | 'phone' | 'vehicleType' | 'plateNumber', string>
>;

export interface CreateState {
  errors?: FieldErrors;
  message?: string;
  /** Shown once after creating: the driver and their temporary password. */
  created?: { driver: Driver; temporaryPassword: string; expiresAt: string };
  /** What was typed, so a failed attempt keeps it. */
  values?: Record<string, string>;
}

export interface UpdateState {
  errors?: FieldErrors;
  message?: string;
  saved?: boolean;
}

const text = (form: FormData, name: string) => {
  const v = form.get(name);
  return typeof v === 'string' ? v.trim() : '';
};

/** The same rules as the backend's driver schema, so mistakes show next to the field. */
function checkDetails(form: FormData) {
  const errors: FieldErrors = {};
  const fullName = text(form, 'fullName');
  const vehicleType = text(form, 'vehicleType');
  const plateNumber = text(form, 'plateNumber');
  if (!fullName) errors.fullName = 'Enter the driver’s full name.';
  else if (fullName.length > 120) errors.fullName = 'Use at most 120 characters.';
  if (vehicleType.length < 2 || vehicleType.length > 40) errors.vehicleType = 'Choose a vehicle.';
  if (plateNumber && (plateNumber.length < 2 || plateNumber.length > 20))
    errors.plateNumber = 'A plate number has 2 to 20 characters.';
  return { errors, fullName, vehicleType, plateNumber };
}

/** Server Actions are reachable without the page, so each one checks the role itself. */
async function requireAdmin() {
  const { company } = await currentUser();
  return company.role === 'COMPANY_ADMIN';
}

export async function createDriver(_prev: CreateState, form: FormData): Promise<CreateState> {
  const values = Object.fromEntries(
    ['fullName', 'phone', 'vehicleType', 'plateNumber', 'preferredLanguage'].map((k) => [
      k,
      text(form, k),
    ]),
  );
  if (!(await requireAdmin())) return { message: 'Only Company Admins can add drivers.', values };

  const { errors, fullName, vehicleType, plateNumber } = checkDetails(form);
  const phone = text(form, 'phone').replace(/[\s\-()]/g, '');
  if (!/^\+[1-9][0-9]{7,14}$/.test(phone))
    errors.phone = 'Enter the number in international format, e.g. +252634000000.';
  const preferredLanguage = text(form, 'preferredLanguage') === 'en' ? 'en' : 'so';
  if (Object.keys(errors).length) return { errors, values };

  const result = await backend<{
    driver: Driver;
    temporaryPassword: string;
    temporaryPasswordExpiresAt: string;
  }>('POST', '/company/drivers', {
    fullName,
    phone,
    vehicleType,
    plateNumber: plateNumber || undefined,
    preferredLanguage,
  });
  if (!result.ok) {
    if (result.error.code === 'PHONE_IN_USE')
      return { errors: { phone: 'An account with this phone number already exists.' }, values };
    return { message: result.error.message, values };
  }
  return {
    created: {
      driver: result.data.driver,
      temporaryPassword: result.data.temporaryPassword,
      expiresAt: result.data.temporaryPasswordExpiresAt,
    },
  };
}

export async function updateDriver(
  id: string,
  _prev: UpdateState,
  form: FormData,
): Promise<UpdateState> {
  if (!(await requireAdmin())) return { message: 'Only Company Admins can change drivers.' };
  const { errors, fullName, vehicleType, plateNumber } = checkDetails(form);
  if (Object.keys(errors).length) return { errors };
  const result = await backend<{ driver: Driver }>('PATCH', `/company/drivers/${id}`, {
    fullName,
    vehicleType,
    plateNumber: plateNumber || null,
  });
  if (!result.ok) return { message: result.error.message };
  refresh();
  return { saved: true };
}

export async function setDriverStatus(
  id: string,
  status: 'ACTIVE' | 'DISABLED',
): Promise<{ message?: string }> {
  if (!(await requireAdmin())) return { message: 'Only Company Admins can change drivers.' };
  const result = await backend<{ driver: Driver }>('PATCH', `/company/drivers/${id}`, { status });
  if (!result.ok) return { message: result.error.message };
  redirect(`/drivers?${status === 'DISABLED' ? 'deactivated' : 'reactivated'}=${id}`);
}
