'use server';

import { redirect } from 'next/navigation';
import { refresh } from 'next/cache';
import { backend } from '../../../lib/backend';
import type { StaffRole } from '../../../lib/roles';
import type { StaffMember } from '../../../lib/settings';
import { currentUser } from '../../../lib/session';

export type Section = 'profile' | 'pricing' | 'rules';

export interface SaveState {
  errors?: Record<string, string>;
  message?: string;
  saved?: boolean;
  /** What was typed, so a failed attempt keeps it. */
  values?: Record<string, string>;
}

const text = (form: FormData, name: string) => {
  const v = form.get(name);
  return typeof v === 'string' ? v.trim() : '';
};

/** Server Actions are reachable without the page, so each one checks the role itself. */
async function isAdmin() {
  const { company } = await currentUser();
  return company.role === 'COMPANY_ADMIN';
}

const PHONE = /^\+[1-9][0-9]{7,14}$/;
const MONEY = /^\d{1,8}(\.\d{1,2})?$/;

/**
 * The same rules as the backend's settings schema, so mistakes show next to the field. Each
 * card saves only its own fields.
 */
function read(section: Section, form: FormData) {
  const errors: Record<string, string> = {};
  if (section === 'profile') {
    const name = text(form, 'name');
    const contactPhone = text(form, 'contactPhone').replace(/[\s\-()]/g, '');
    const contactEmail = text(form, 'contactEmail');
    if (name.length < 2 || name.length > 120)
      errors.name = 'The company name has 2 to 120 characters.';
    if (contactPhone && !PHONE.test(contactPhone))
      errors.contactPhone = 'Enter the number in international format, e.g. +252634000000.';
    if (
      contactEmail &&
      (!/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(contactEmail) || contactEmail.length > 254)
    )
      errors.contactEmail = 'Enter an email address like ops@example.com.';
    // Empty clears a contact.
    return { errors, body: { name, contactPhone, contactEmail } };
  }
  if (section === 'pricing') {
    const baseFee = text(form, 'baseFee');
    const perKmFee = text(form, 'perKmFee');
    const currency = text(form, 'currency').toUpperCase();
    const money = 'Enter an amount like 2.50 (no minus, at most 2 decimals).';
    if (!MONEY.test(baseFee)) errors.baseFee = money;
    if (!MONEY.test(perKmFee)) errors.perKmFee = money;
    if (!/^[A-Z]{3}$/.test(currency)) errors.currency = 'Use a 3-letter currency code, e.g. USD.';
    return { errors, body: { baseFee, perKmFee, currency } };
  }
  const whole = (name: string, min: number, max: number, label: string) => {
    const raw = text(form, name);
    const n = Number(raw);
    if (!/^\d+$/.test(raw) || n < min || n > max)
      errors[name] = `${label} must be a whole number from ${min} to ${max}.`;
    return n;
  };
  const maxConcurrentPerDriver = whole('maxConcurrentPerDriver', 1, 20, 'This');
  const assignmentTimeoutMin = whole('assignmentTimeoutMin', 1, 120, 'This');
  const openPoolEnabled = form.get('openPoolEnabled') === 'on';
  return { errors, body: { maxConcurrentPerDriver, assignmentTimeoutMin, openPoolEnabled } };
}

export async function saveSettings(
  section: Section,
  _prev: SaveState,
  form: FormData,
): Promise<SaveState> {
  const values = Object.fromEntries(
    [...form.keys()].filter((k) => !k.startsWith('$')).map((k) => [k, text(form, k)]),
  );
  if (section === 'rules')
    values.openPoolEnabled = form.get('openPoolEnabled') === 'on' ? 'on' : '';
  if (!(await isAdmin())) return { message: 'Only Company Admins can change settings.', values };
  const { errors, body } = read(section, form);
  if (Object.keys(errors).length) return { errors, values };
  const result = await backend('PATCH', '/company/settings', body);
  if (!result.ok) return { message: result.error.message, values };
  refresh();
  return { saved: true };
}

export interface CreateStaffState {
  errors?: Partial<Record<'fullName' | 'phone' | 'role', string>>;
  message?: string;
  /** Shown once after creating: the member and their temporary password. */
  created?: { member: StaffMember; temporaryPassword: string; expiresAt: string };
  values?: Record<string, string>;
}

export async function createStaff(
  _prev: CreateStaffState,
  form: FormData,
): Promise<CreateStaffState> {
  const values = Object.fromEntries(
    ['fullName', 'phone', 'role', 'preferredLanguage'].map((k) => [k, text(form, k)]),
  );
  if (!(await isAdmin())) return { message: 'Only Company Admins can add staff.', values };

  const errors: CreateStaffState['errors'] = {};
  const fullName = values.fullName!;
  const phone = values.phone!.replace(/[\s\-()]/g, '');
  const role = values.role as StaffRole;
  if (!fullName) errors.fullName = 'Enter their full name.';
  else if (fullName.length > 120) errors.fullName = 'Use at most 120 characters.';
  if (!PHONE.test(phone))
    errors.phone = 'Enter the number in international format, e.g. +252634000000.';
  if (role !== 'COMPANY_ADMIN' && role !== 'COMPANY_STAFF') errors.role = 'Choose a role.';
  if (Object.keys(errors).length) return { errors, values };

  const result = await backend<{
    member: StaffMember;
    temporaryPassword: string;
    temporaryPasswordExpiresAt: string;
  }>('POST', '/company/staff', {
    fullName,
    phone,
    role,
    preferredLanguage: values.preferredLanguage === 'en' ? 'en' : 'so',
  });
  if (!result.ok) {
    if (result.error.code === 'PHONE_IN_USE')
      return { errors: { phone: 'An account with this phone number already exists.' }, values };
    return { message: result.error.message, values };
  }
  return {
    created: {
      member: result.data.member,
      temporaryPassword: result.data.temporaryPassword,
      expiresAt: result.data.temporaryPasswordExpiresAt,
    },
  };
}

export interface RoleState {
  message?: string;
  saved?: boolean;
}

export async function changeStaffRole(
  id: string,
  _prev: RoleState,
  form: FormData,
): Promise<RoleState> {
  if (!(await isAdmin())) return { message: 'Only Company Admins can change staff.' };
  const role = text(form, 'role');
  if (role !== 'COMPANY_ADMIN' && role !== 'COMPANY_STAFF') return { message: 'Choose a role.' };
  const result = await backend('PATCH', `/company/staff/${id}`, { role });
  if (!result.ok) return { message: result.error.message };
  refresh();
  return { saved: true };
}

export async function setStaffStatus(
  id: string,
  status: 'ACTIVE' | 'DISABLED',
): Promise<{ message?: string }> {
  if (!(await isAdmin())) return { message: 'Only Company Admins can change staff.' };
  const result = await backend('PATCH', `/company/staff/${id}`, { status });
  if (!result.ok) return { message: result.error.message };
  redirect(`/settings/staff?${status === 'DISABLED' ? 'deactivated' : 'reactivated'}=${id}`);
}
