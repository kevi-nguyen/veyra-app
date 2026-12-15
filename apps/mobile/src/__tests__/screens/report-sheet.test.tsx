import { fireEvent, screen, waitFor } from '@testing-library/react-native';

import { ReportSheet } from '@/components/ReportSheet';
import { submitReport } from '@/lib/queries/reports';

import { renderWithProviders } from '../test-utils';

jest.mock('@/lib/queries/reports', () => ({
  ...jest.requireActual('@/lib/queries/reports'),
  submitReport: jest.fn(async () => {}),
}));

const submitMock = submitReport as jest.MockedFunction<typeof submitReport>;

beforeEach(() => {
  jest.clearAllMocks();
});

const renderSheet = (targetType: 'piece' | 'user', onClose = jest.fn()) => {
  renderWithProviders(
    <ReportSheet visible onClose={onClose} reporterId="viewer-1" targetType={targetType} targetId="target-1" />,
  );
  return onClose;
};

describe('ReportSheet', () => {
  it('offers provenance reasons for content, not for profiles (§7.12A/§7.13)', () => {
    renderSheet('piece');
    expect(screen.getByText('Report this piece')).toBeOnTheScreen();
    expect(screen.getByText('AI-generated but not labeled')).toBeOnTheScreen();
    expect(screen.getByText('Spam')).toBeOnTheScreen();
  });

  it('hides provenance reasons when reporting a profile', () => {
    renderSheet('user');
    expect(screen.getByText('Report this profile')).toBeOnTheScreen();
    expect(screen.getByText('Harassment')).toBeOnTheScreen();
    expect(screen.queryByText('AI-generated but not labeled')).not.toBeOnTheScreen();
  });

  it('cannot send without a reason', () => {
    renderSheet('piece');
    expect(screen.getByRole('button', { name: 'Send report' })).toBeDisabled();
  });

  it('requires details for "Other"', () => {
    renderSheet('piece');

    fireEvent.press(screen.getByText('Other'));
    expect(screen.getByText('Details')).toBeOnTheScreen();
    expect(screen.getByRole('button', { name: 'Send report' })).toBeDisabled();

    fireEvent.changeText(screen.getByLabelText('Details'), 'Impersonating a brand account');
    expect(screen.getByRole('button', { name: 'Send report' })).not.toBeDisabled();
  });

  it('submits the selected reason, confirms, and closes', async () => {
    const onClose = renderSheet('piece');

    fireEvent.press(screen.getByText('Spam'));
    fireEvent.press(screen.getByRole('button', { name: 'Send report' }));

    await waitFor(() =>
      expect(submitMock).toHaveBeenCalledWith({
        reporterId: 'viewer-1',
        targetType: 'piece',
        targetId: 'target-1',
        reason: 'spam',
        details: null,
      }),
    );
    expect(await screen.findByText('Report sent. Thank you for helping keep Veyra safe.')).toBeOnTheScreen();
    expect(onClose).toHaveBeenCalled();
  });

  it('keeps the sheet open and shows an error toast when submission fails', async () => {
    submitMock.mockRejectedValueOnce(new Error('boom'));
    const onClose = renderSheet('piece');

    fireEvent.press(screen.getByText('Harassment'));
    fireEvent.press(screen.getByRole('button', { name: 'Send report' }));

    expect(await screen.findByText('Couldn’t send the report. Try again.')).toBeOnTheScreen();
    expect(onClose).not.toHaveBeenCalled();
  });
});
