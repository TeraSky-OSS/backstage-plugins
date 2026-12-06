import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { SidePanel } from './SidePanel';

describe('SidePanel', () => {
  it('renders nothing while closed', () => {
    render(
      <SidePanel open={false} onClose={jest.fn()} aria-label="Details">
        <p>panel body</p>
      </SidePanel>,
    );
    expect(screen.queryByText('panel body')).not.toBeInTheDocument();
  });

  it('renders its content in a labelled dialog while open', () => {
    render(
      <SidePanel open onClose={jest.fn()} aria-label="Details">
        <p>panel body</p>
      </SidePanel>,
    );
    expect(screen.getByRole('dialog', { name: 'Details' })).toBeInTheDocument();
    expect(screen.getByText('panel body')).toBeInTheDocument();
  });

  it('asks to close on Escape', async () => {
    const onClose = jest.fn();
    render(
      <SidePanel open onClose={onClose} aria-label="Details">
        <button>inside</button>
      </SidePanel>,
    );
    await userEvent.keyboard('{Escape}');
    expect(onClose).toHaveBeenCalledTimes(1);
  });
});
