import axios from 'axios';
import { useCallback, useEffect, useRef, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { toast } from 'sonner';
import { getGoogleRedirectResult, signInWithGooglePopup, signInWithGoogleRedirect } from '../../firebase.ts';

const redirectStartedKey = 'hbus_google_signin_redirect_started';

const SignIn = () => {
    const navigate = useNavigate();
    const hasCheckedRedirect = useRef(false);
    const [isSigningIn, setIsSigningIn] = useState(false);

    const completeUserSignIn = useCallback(async (email: string, displayName: string) => {
        await toast.promise(
            (async () => {
                const usersUrl = `${import.meta.env.VITE_APP_API}/api/users`;
                console.log('[hbus signin] Requesting existing users.', { usersUrl });
                let response;
                try {
                    response = await axios.get(usersUrl);
                } catch (error) {
                    if (axios.isAxiosError(error)) {
                        console.error('[hbus signin] Existing users request failed.', {
                            message: error.message,
                            status: error.response?.status ?? null,
                            statusText: error.response?.statusText ?? null,
                            url: error.config?.url ?? usersUrl,
                            responseData: error.response?.data ?? null,
                        });
                    } else {
                        console.error('[hbus signin] Existing users request failed.', error);
                    }
                    throw error;
                }

                const users = response.data;
                console.log('[hbus signin] Existing users response.', {
                    status: response.status,
                    statusText: response.statusText,
                    url: usersUrl,
                    count: Array.isArray(users) ? users.length : null,
                });
                const existingUser = Array.isArray(users)
                    ? users.some((user) => user?.email === email)
                    : false;

                if (!existingUser) {
                    console.log('[hbus signin] User is not registered; opening registration.', {
                        email,
                        displayName,
                    });
                    navigate('/register', {
                        replace: true,
                        state: { email, displayName },
                    });
                    return;
                }

                const userRecord = Array.isArray(users)
                    ? users.find((user) => user?.email === email)
                    : null;
                const role = userRecord?.role ?? 'D';
                const userId = userRecord?.userId ?? userRecord?._id ?? '';
                console.log('[hbus signin] User is registered; saving login state.', {
                    email,
                    role,
                    userId,
                });

                localStorage.setItem('hbus_user_logged_in', 'true');
                localStorage.setItem('hbus_user_email', email);
                localStorage.setItem('hbus_user_role', role);
                localStorage.setItem('hbus_user_id', userId);
                localStorage.setItem('hbus_user_viewaccess', JSON.stringify(userRecord?.viewaccess ?? []));
                localStorage.setItem('hbus_user_editaccess', JSON.stringify(userRecord?.editaccess ?? []));
                navigate('/', { replace: true });
            })(),
            {
                loading: 'Signing in with Google...',
                success: 'Signed in successfully.',
                error: 'Google sign-in failed.',
            },
        );
    }, [navigate]);

    useEffect(() => {
        if (hasCheckedRedirect.current) {
            console.log('[hbus signin] Skipping duplicate redirect check.');
            return;
        }
        hasCheckedRedirect.current = true;

        const completeRedirectSignIn = async () => {
            const redirectStarted = sessionStorage.getItem(redirectStartedKey) === 'true';
            try {
                console.log('[hbus signin] Checking Firebase redirect result.', {
                    href: window.location.href,
                    redirectStarted,
                    apiBase: import.meta.env.VITE_APP_API,
                });
                setIsSigningIn(redirectStarted);
                const result = await getGoogleRedirectResult();
                if (!result?.user) {
                    if (redirectStarted) {
                        console.error('[hbus signin] Firebase returned no user after redirect.');
                        toast.error('Google sign-in did not complete. Please try again.');
                    } else {
                        console.log('[hbus signin] No pending Google redirect.');
                    }
                    sessionStorage.removeItem(redirectStartedKey);
                    setIsSigningIn(false);
                    return;
                }

                sessionStorage.removeItem(redirectStartedKey);
                const email = result.user.email;
                console.log('[hbus signin] Firebase redirect result received.', {
                    email: email ?? null,
                    displayName: result.user.displayName ?? null,
                });
                if (!email) {
                    throw new Error('Google sign-in did not return an email.');
                }

                await completeUserSignIn(email, result.user.displayName ?? '');
            } catch (error) {
                sessionStorage.removeItem(redirectStartedKey);
                setIsSigningIn(false);
                console.error('[hbus signin] Redirect sign-in failed.', error);
                toast.error(error instanceof Error ? error.message : 'Google sign-in failed.');
            }
        };

        void completeRedirectSignIn();
    }, [completeUserSignIn]);

    const handleGoogleSignIn = () => {
        const isMobile = /Android|iPhone|iPad|iPod|Mobile/i.test(navigator.userAgent);
        setIsSigningIn(true);

        if (isMobile) {
            sessionStorage.setItem(redirectStartedKey, 'true');
            console.log('[hbus signin] Starting mobile-safe Firebase redirect.', {
                href: window.location.href,
                apiBase: import.meta.env.VITE_APP_API,
            });
            void signInWithGoogleRedirect().catch((error: unknown) => {
                sessionStorage.removeItem(redirectStartedKey);
                setIsSigningIn(false);
                console.error('[hbus signin] Redirect start failed.', error);
                toast.error(error instanceof Error ? error.message : 'Google sign-in failed.');
            });
            return;
        }

        console.log('[hbus signin] Starting desktop Firebase popup.', {
            href: window.location.href,
            apiBase: import.meta.env.VITE_APP_API,
        });
        void signInWithGooglePopup()
            .then(async (result) => {
                const email = result?.user?.email;
                if (!email) {
                    throw new Error('Google sign-in did not return an email.');
                }
                await completeUserSignIn(email, result.user.displayName ?? '');
            })
            .catch((error: unknown) => {
                setIsSigningIn(false);
                console.error('[hbus signin] Popup sign-in failed.', error);
                toast.error(error instanceof Error ? error.message : 'Google sign-in failed.');
            });
    };

    return (
        <main style={{ minHeight: '100vh', display: 'grid', placeItems: 'center' }}>
            <button type="button" onClick={handleGoogleSignIn} disabled={isSigningIn}>
                {isSigningIn ? 'SIGNING IN...' : 'SIGN IN WITH GOOGLE'}
            </button>
        </main>
    );
};

export default SignIn;
