import { fireEvent, screen } from '@testing-library/react-native';

import SignUpScreen from '@/app/(auth)/sign-up';
import { signUp } from '@/lib/auth';

import { renderWithProviders } from '../test-utils';

const mockRouter = { push: jest.fn(), replace: jest.fn(), back: jest.fn() };
jest.mock('expo-router', () => ({ useRouter: () => mockRouter }));

jest.mock('@/lib/auth', () => ({
  ...jest.requireActual('@/lib/auth'),
  signUp: jest.fn(),
}));

const signUpMock = signUp as jest.MockedFunction<typeof signUp>;

const fillValidForm = () => {
  fireEvent.changeText(screen.getByPlaceholderText('you@example.com'), ' Kevin@Example.com ');
  fireEvent.changeText(screen.getByPlaceholderText('At least 6 characters'), 'hunter22');
  fireEvent.press(screen.getByRole('checkbox'));
};

beforeEach(() => {
  jest.clearAllMocks();
});

describe('SignUpScreen', () => {
  it('shows every §7.1 field error on an empty submit and does not call signUp', () => {
    renderWithProviders(<SignUpScreen />);

    fireEvent.press(screen.getByRole('button', { name: 'Create account' }));

    expect(screen.getByText('Enter a valid email address.')).toBeOnTheScreen();
    expect(screen.getByText('Use at least 6 characters.')).toBeOnTheScreen();
    expect(screen.getByText('Please accept the Terms and Privacy Policy to continue.')).toBeOnTheScreen();
    expect(signUpMock).not.toHaveBeenCalled();
  });

  it('blocks submission until the ToS checkbox is accepted', () => {
    renderWithProviders(<SignUpScreen />);

    fireEvent.changeText(screen.getByPlaceholderText('you@example.com'), 'kevin@example.com');
    fireEvent.changeText(screen.getByPlaceholderText('At least 6 characters'), 'hunter22');
    fireEvent.press(screen.getByRole('button', { name: 'Create account' }));

    expect(screen.getByText('Please accept the Terms and Privacy Policy to continue.')).toBeOnTheScreen();
    expect(signUpMock).not.toHaveBeenCalled();
  });

  it('signs up with the normalized email and shows the confirmation state when there is no session yet', async () => {
    signUpMock.mockResolvedValueOnce({ needsConfirmation: true });
    renderWithProviders(<SignUpScreen />);

    fillValidForm();
    fireEvent.press(screen.getByRole('button', { name: 'Create account' }));

    expect(await screen.findByText('Check your email')).toBeOnTheScreen();
    expect(signUpMock).toHaveBeenCalledWith('kevin@example.com', 'hunter22');
  });

  it('stays on the form when a session exists (the root guard handles routing)', async () => {
    signUpMock.mockResolvedValueOnce({ needsConfirmation: false });
    renderWithProviders(<SignUpScreen />);

    fillValidForm();
    fireEvent.press(screen.getByRole('button', { name: 'Create account' }));

    expect(await screen.findByText('Create your account')).toBeOnTheScreen();
    expect(screen.queryByText('Check your email')).not.toBeOnTheScreen();
  });

  it('surfaces a mapped error message when signup fails', async () => {
    signUpMock.mockRejectedValueOnce(new Error('boom'));
    renderWithProviders(<SignUpScreen />);

    fillValidForm();
    fireEvent.press(screen.getByRole('button', { name: 'Create account' }));

    expect(await screen.findByText('Something went wrong. Please try again.')).toBeOnTheScreen();
  });
});
