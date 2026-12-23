import { cleanup, render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { Building2, House, Inbox, Package, Settings, Trash2, Truck } from 'lucide-react';
import { useState } from 'react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import {
  Button,
  Card,
  DataTable,
  EmptyState,
  IconButton,
  Modal,
  Select,
  Sidebar,
  StatusPill,
  TextField,
  deliveryStatuses,
  statusLabels,
  type Column,
} from '../src';
import { expectNoAxeViolations } from './axe';

afterEach(cleanup);

describe('Button', () => {
  it('is a real button, named by its text, primary by default', async () => {
    const onClick = vi.fn();
    const { container } = render(
      <Button icon={Truck} onClick={onClick}>
        Assign driver
      </Button>,
    );
    const button = screen.getByRole('button', { name: 'Assign driver' });
    expect(button.getAttribute('type')).toBe('button');
    expect(button.className).toContain('bg-accent');
    expect(button.className).toContain('text-accent-foreground');
    expect(button.className).not.toContain('text-white');
    expect(button.querySelector('svg')?.getAttribute('aria-hidden')).toBe('true');
    await userEvent.click(button);
    expect(onClick).toHaveBeenCalledOnce();
    await expectNoAxeViolations(container);
  });

  it('works from the keyboard: Tab to focus, Enter and Space to press', async () => {
    const onClick = vi.fn();
    render(<Button onClick={onClick}>Save</Button>);
    await userEvent.tab();
    expect(document.activeElement).toBe(screen.getByRole('button', { name: 'Save' }));
    await userEvent.keyboard('{Enter}');
    await userEvent.keyboard(' ');
    expect(onClick).toHaveBeenCalledTimes(2);
  });

  it('loading keeps the label, is busy and cannot be pressed', async () => {
    const onClick = vi.fn();
    render(
      <Button loading onClick={onClick}>
        Saving
      </Button>,
    );
    const button = screen.getByRole('button', { name: 'Saving' });
    expect(button.getAttribute('aria-busy')).toBe('true');
    expect((button as HTMLButtonElement).disabled).toBe(true);
    await userEvent.click(button);
    expect(onClick).not.toHaveBeenCalled();
  });

  it('has the variants and the 32/40/48 heights', () => {
    render(
      <>
        <Button variant="secondary" size="sm">
          A
        </Button>
        <Button variant="danger" size="lg" type="submit">
          B
        </Button>
      </>,
    );
    const a = screen.getByRole('button', { name: 'A' });
    const b = screen.getByRole('button', { name: 'B' });
    expect(a.className).toContain('border-primary');
    expect(a.className).toContain('h-8');
    expect(b.className).toContain('bg-error-text');
    expect(b.className).toContain('h-12');
    expect(b.getAttribute('type')).toBe('submit');
  });
});

describe('IconButton', () => {
  it('always has an accessible name and a tooltip', async () => {
    const onClick = vi.fn();
    const { container } = render(
      <IconButton icon={Trash2} label="Delete driver" onClick={onClick} />,
    );
    const button = screen.getByRole('button', { name: 'Delete driver' });
    expect(button.getAttribute('title')).toBe('Delete driver');
    button.focus();
    await userEvent.keyboard('{Enter}');
    expect(onClick).toHaveBeenCalledOnce();
    await expectNoAxeViolations(container);
  });
});

describe('TextField', () => {
  it('links label, hint and input', async () => {
    const { container } = render(
      <TextField label="Plate number" hint="As written on the vehicle." name="plate" />,
    );
    const input = screen.getByLabelText('Plate number');
    expect(input.getAttribute('aria-invalid')).toBeNull();
    const hint = document.getElementById(input.getAttribute('aria-describedby')!);
    expect(hint?.textContent).toBe('As written on the vehicle.');
    await userEvent.type(input, 'SL-1');
    expect((input as HTMLInputElement).value).toBe('SL-1');
    await expectNoAxeViolations(container);
  });

  it('an error replaces the hint and marks the input invalid', async () => {
    const { container } = render(
      <TextField
        label="Phone number"
        hint="With country code"
        error="Enter a phone number"
        required
      />,
    );
    const input = screen.getByLabelText(/Phone number/);
    expect(input.getAttribute('aria-invalid')).toBe('true');
    expect((input as HTMLInputElement).required).toBe(true);
    expect(screen.getByText('Enter a phone number').id).toBe(
      input.getAttribute('aria-describedby'),
    );
    expect(screen.queryByText('With country code')).toBeNull();
    await expectNoAxeViolations(container);
  });
});

describe('Select', () => {
  it('is a labelled native select with a placeholder', async () => {
    const onChange = vi.fn();
    const { container } = render(
      <Select
        label="Driver"
        placeholder="Choose a driver"
        options={[
          { value: 'd1', label: 'Omar' },
          { value: 'd2', label: 'Hodan', disabled: true },
        ]}
        onChange={(e) => onChange(e.target.value)}
      />,
    );
    const select = screen.getByRole('combobox', { name: 'Driver' });
    expect(
      within(select)
        .getAllByRole('option')
        .map((o) => o.textContent),
    ).toEqual(['Choose a driver', 'Omar', 'Hodan']);
    await userEvent.selectOptions(select, 'd1');
    expect(onChange).toHaveBeenCalledWith('d1');
    await expectNoAxeViolations(container);
  });
});

describe('Card', () => {
  it('is a section named by its heading, at the level asked for', async () => {
    const { container } = render(
      <Card
        title="Today"
        headingLevel={3}
        description="Deliveries created today"
        actions={<Button>Export</Button>}
      >
        <p>12</p>
      </Card>,
    );
    expect(screen.getByRole('heading', { level: 3, name: 'Today' })).toBeTruthy();
    expect(screen.getByText('Deliveries created today')).toBeTruthy();
    expect(screen.getByRole('button', { name: 'Export' })).toBeTruthy();
    await expectNoAxeViolations(container);
  });
});

describe('StatusPill', () => {
  it('shows an icon and words for every status, never colour alone', async () => {
    const { container } = render(
      <div>
        {deliveryStatuses.map((s) => (
          <StatusPill key={s} status={s} />
        ))}
      </div>,
    );
    for (const s of deliveryStatuses) {
      const pill = screen.getByText(statusLabels[s]);
      expect(pill.getAttribute('data-status')).toBe(s);
      expect(pill.querySelector('svg')?.getAttribute('aria-hidden')).toBe('true');
    }
    expect(screen.getByText('In transit').className).toContain('text-accent-text');
    expect(screen.getByText('Delivered').className).toContain('text-success-text');
    await expectNoAxeViolations(container);
  });

  it('takes a translated label', () => {
    render(<StatusPill status="DELIVERED" label="La gaarsiiyay" />);
    expect(screen.getByText('La gaarsiiyay')).toBeTruthy();
  });
});

describe('DataTable', () => {
  type Row = { id: string; code: string; fee: number };
  const columns: Column<Row>[] = [
    { key: 'code', header: 'Tracking code', cell: (r) => r.code },
    { key: 'fee', header: 'Fee', cell: (r) => r.fee.toFixed(2), numeric: true },
    {
      key: 'actions',
      header: 'Actions',
      hideHeader: true,
      cell: () => <Button size="sm">Open</Button>,
    },
  ];

  it('has a caption, column headers and one row per item', async () => {
    const { container } = render(
      <DataTable
        caption="Deliveries"
        columns={columns}
        rows={[
          { id: 'a', code: 'GA-1', fee: 3 },
          { id: 'b', code: 'GA-2', fee: 12.5 },
        ]}
        rowKey={(r) => r.id}
      />,
    );
    const table = screen.getByRole('table', { name: 'Deliveries' });
    expect(
      within(table)
        .getAllByRole('columnheader')
        .map((h) => h.textContent),
    ).toEqual(['Tracking code', 'Fee', 'Actions']);
    for (const h of within(table).getAllByRole('columnheader')) {
      expect(h.getAttribute('scope')).toBe('col');
    }
    const rows = within(table).getAllByRole('row');
    expect(rows).toHaveLength(3);
    const fee = within(rows[2]).getByText('12.50');
    expect(fee.className).toContain('tabular-nums');
    await expectNoAxeViolations(container);
  });

  it('shows the empty message across all columns', async () => {
    const { container } = render(
      <DataTable
        caption="Drivers"
        hideCaption
        columns={columns}
        rows={[]}
        rowKey={(r) => r.id}
        empty="No drivers yet."
      />,
    );
    const cell = screen.getByText('No drivers yet.');
    expect(cell.getAttribute('colspan')).toBe('3');
    expect(screen.getByRole('table', { name: 'Drivers' })).toBeTruthy();
    await expectNoAxeViolations(container);
  });
});

describe('EmptyState', () => {
  it('shows the title, text and action', async () => {
    const { container } = render(
      <EmptyState
        icon={Inbox}
        title="No deliveries yet"
        description="New requests appear here."
        action={<Button>Create delivery</Button>}
      />,
    );
    expect(screen.getByText('No deliveries yet')).toBeTruthy();
    expect(screen.getByRole('button', { name: 'Create delivery' })).toBeTruthy();
    await expectNoAxeViolations(container);
  });
});

describe('Sidebar', () => {
  const items = [
    { href: '/', label: 'Overview', icon: House },
    { href: '/deliveries', label: 'Deliveries', icon: Package },
    { href: '/settings', label: 'Settings', icon: Settings },
  ];

  it('company: a named navigation with the current page marked', async () => {
    const { container } = render(
      <Sidebar variant="company" title="Borama Express" items={items} currentHref="/deliveries" />,
    );
    const nav = screen.getByRole('navigation', { name: 'Main' });
    const links = within(nav).getAllByRole('link');
    expect(links.map((l) => l.textContent)).toEqual(['Overview', 'Deliveries', 'Settings']);
    expect(within(nav).getByRole('link', { name: 'Deliveries' }).getAttribute('aria-current')).toBe(
      'page',
    );
    expect(
      within(nav).getByRole('link', { name: 'Overview' }).getAttribute('aria-current'),
    ).toBeNull();
    expect(screen.getByText('Borama Express')).toBeTruthy();
    expect(screen.queryByText('PLATFORM ADMIN')).toBeNull();
    await expectNoAxeViolations(container);
  });

  it('links are reachable with Tab in order', async () => {
    render(<Sidebar variant="company" title="Borama Express" items={items} />);
    await userEvent.tab();
    expect(document.activeElement?.textContent).toBe('Overview');
    await userEvent.tab();
    expect(document.activeElement?.textContent).toBe('Deliveries');
  });

  it('platform: PLATFORM ADMIN label and orange top border', async () => {
    const { container } = render(
      <Sidebar
        variant="platform"
        title="Super Admin"
        items={[{ href: '/companies', label: 'Companies', icon: Building2 }]}
        footer={<Button variant="ghost">Log out</Button>}
      />,
    );
    expect(screen.getByText('PLATFORM ADMIN')).toBeTruthy();
    const aside = container.querySelector('aside')!;
    expect(aside.getAttribute('data-variant')).toBe('platform');
    expect(aside.className).toContain('border-orange');
    expect(screen.getByRole('button', { name: 'Log out' })).toBeTruthy();
    await expectNoAxeViolations(container);
  });

  it('uses the link renderer it is given (Next.js Link)', () => {
    const link = vi.fn(({ href, children, ...rest }) => (
      <a href={href} data-router="yes" {...rest}>
        {children}
      </a>
    ));
    render(<Sidebar variant="company" title="X" items={items} link={link} />);
    expect(link).toHaveBeenCalledTimes(3);
    expect(screen.getByRole('link', { name: 'Settings' }).getAttribute('data-router')).toBe('yes');
  });
});

describe('Modal', () => {
  function Harness({ onConfirm = () => {} }: { onConfirm?: () => void }) {
    const [open, setOpen] = useState(false);
    return (
      <>
        <Button onClick={() => setOpen(true)}>Suspend company</Button>
        <Modal
          open={open}
          onClose={() => setOpen(false)}
          title="Suspend Borama Express?"
          description="Its staff and drivers lose access until it is reactivated."
          footer={
            <>
              <Button variant="secondary" onClick={() => setOpen(false)}>
                Cancel
              </Button>
              <Button variant="danger" onClick={onConfirm}>
                Suspend
              </Button>
            </>
          }
        />
      </>
    );
  }

  it('opens as a named modal dialog with focus inside', async () => {
    render(<Harness />);
    await userEvent.click(screen.getByRole('button', { name: 'Suspend company' }));
    const dialog = screen.getByRole('dialog', { name: 'Suspend Borama Express?' });
    expect(dialog.getAttribute('aria-modal')).toBe('true');
    expect(dialog.getAttribute('aria-describedby')).toBeTruthy();
    expect(dialog.contains(document.activeElement)).toBe(true);
    expect(document.body.style.overflow).toBe('hidden');
    await expectNoAxeViolations(document.body);
  });

  it('Tab and Shift+Tab stay inside the dialog', async () => {
    render(<Harness />);
    await userEvent.click(screen.getByRole('button', { name: 'Suspend company' }));
    const dialog = screen.getByRole('dialog');
    expect(document.activeElement).toBe(within(dialog).getByRole('button', { name: 'Close' }));
    await userEvent.tab();
    await userEvent.tab();
    expect(document.activeElement).toBe(within(dialog).getByRole('button', { name: 'Suspend' }));
    await userEvent.tab();
    expect(document.activeElement).toBe(within(dialog).getByRole('button', { name: 'Close' }));
    await userEvent.tab({ shift: true });
    expect(document.activeElement).toBe(within(dialog).getByRole('button', { name: 'Suspend' }));
  });

  it('Escape closes it and focus returns to the opener', async () => {
    render(<Harness />);
    const opener = screen.getByRole('button', { name: 'Suspend company' });
    await userEvent.click(opener);
    await userEvent.keyboard('{Escape}');
    expect(screen.queryByRole('dialog')).toBeNull();
    expect(document.activeElement).toBe(opener);
    expect(document.body.style.overflow).toBe('');
  });

  it('the close button and the backdrop close it; actions run', async () => {
    const onConfirm = vi.fn();
    render(<Harness onConfirm={onConfirm} />);
    await userEvent.click(screen.getByRole('button', { name: 'Suspend company' }));
    await userEvent.click(screen.getByRole('button', { name: 'Suspend' }));
    expect(onConfirm).toHaveBeenCalledOnce();
    await userEvent.click(screen.getByRole('button', { name: 'Close' }));
    expect(screen.queryByRole('dialog')).toBeNull();

    await userEvent.click(screen.getByRole('button', { name: 'Suspend company' }));
    await userEvent.click(screen.getByTestId('modal-backdrop'));
    expect(screen.queryByRole('dialog')).toBeNull();
  });
});
