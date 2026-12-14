import type { components } from '$lib/api/schema';
import type { PasswordlessPort } from '$lib/application/passwordless';
import { resolve } from '$app/paths';
import { page } from '$app/state';
import { creationToResume } from '$lib/application/invitation';
import { resetBootstrapSession } from '$lib/auth/bootstrap';
import { completeAuthSignIn } from '$lib/auth/complete-sign-in';
import { switchInvitationAccount } from '$lib/auth/invitation-claims';
import { workspace } from '$lib/composition/workspace';
import { mobileAppStoreUrls } from '$lib/env/app-env';
import { lang } from '$lib/i18n';
import { prepareCreationOnboarding } from '$lib/onboarding/creation-admission';
import { PasswordlessPanelState } from '$lib/smart-components/passwordless-panel/passwordless-panel-state.svelte';
import { ApiError } from '@maya-invest/edaya-api-client';
import { onMount, tick, untrack } from 'svelte';
import { SvelteURLSearchParams } from 'svelte/reactivity';
import { fromStore } from 'svelte/store';
import { onboardingContext } from '../../../onboarding/context.svelte';

export function createInvitationState(passwordless: PasswordlessPort) {
    const localeState = fromStore(lang);
    const terms = new PasswordlessPanelState(passwordless);
    let review = $state<components['schemas']['InvitationClaimReview'] | null>(null);
    let accepted = $state<components['schemas']['InvitationClaimResult'] | null>(null);
    let signInContact = $state('');
    let contactConfirmed = $state(false);
    let authenticatorCode = $state('');
    let secret = $state('');
    let signIn = $state(false);
    let enroll = $state(false);
    let loading = $state(true);
    let busy = $state(false);
    let error = $state('');
    let copied = $state(false);
    const { invitations } = workspace();
    let claim: Awaited<ReturnType<typeof invitations.verify>>;
    let heading: HTMLHeadingElement;
    const token = $derived(page.params.token === 'link' ? new SvelteURLSearchParams(page.url.hash.slice(1)).get('token') ?? '' : page.params.token?.trim() ?? '');
    const mobileRole = $derived(review?.kind === 'teacher' || review?.kind === 'guardian' ? review.kind : null);
    const storeUrls = $derived(mobileRole ? mobileAppStoreUrls(mobileRole) : null);
    async function focusStep() {
        await tick();
        heading?.focus();
    }
    $effect(() => {
        const locale = localeState.current;
        if (review && !['teacher', 'guardian'].includes(review.kind) && review.action === 'register')
            untrack(() => void terms.loadTerms(locale));
    });
    function showError(reason: unknown) {
        const key = reason instanceof ApiError
? (reason.body as {
            code?: string;
        })?.code
: undefined;
        if (key === 'terms_version_changed') {
            void terms.loadTerms(localeState.current);
            terms.termsAccepted = false;
        }
        if (key === 'authenticator_required') {
            enroll = true;
            signIn = true;
        }
        if (key === 'invitation_account_mismatch' && review)
            review = { ...review, action: 'switch_account' };
        if (key === 'sign_in_required' && review)
            review = { ...review, action: 'sign_in' };
        if (key === 'terms_version_changed')
            error = 'auth.termsChanged';
        else if (key === 'invitation_account_mismatch' || key === 'sign_in_required')
            error = '';
        else
            error = key === 'rate_limited' ? 'invitation.limited' : key === 'authenticator_required' ? 'invitation.signInAgain' : reason instanceof ApiError && reason.status < 500 ? 'invitation.invalidCode' : 'dataState.error';
    }
    async function verify() {
        if (!token) {
            loading = false;
            error = 'invitation.invalidCode';
            return;
        }
        busy = true;
        loading = true;
        error = '';
        try {
            claim = await invitations.verify(token);
            review = claim.review;
            terms.reset();
            contactConfirmed = false;
            secret = '';
            authenticatorCode = '';
            signIn = false;
            await focusStep();
        }
        catch (reason) {
            review = null;
            showError(reason);
        }
        finally {
            busy = false;
            loading = false;
        }
    }
    onMount(() => {
        void verify();
    });
    async function authorize() {
        if (!review || ['teacher', 'guardian'].includes(review.kind) || busy)
            return;
        busy = true;
        error = '';
        try {
            if (review.action === 'switch_account') {
                await switchInvitationAccount();
                busy = false;
                await verify();
                return;
            }
            if (review.action === 'sign_in') {
                signIn = true;
                await focusStep();
                return;
            }
            const document = terms.terms?.document;
            const response = await claim.complete(
                review.action,
                terms.terms?.enforced && terms.termsAccepted ? document ?? undefined : undefined,
                secret ? authenticatorCode : undefined,
            );
            if (response.state === 'enrollment_required') {
                secret = response.secret ?? '';
            }
            else {
                accepted = response;
                review = null;
                terms.reset();
                secret = '';
                authenticatorCode = '';
                contactConfirmed = false;
                resetBootstrapSession();
                if (typeof window !== 'undefined')
                    window.history.replaceState({}, '', resolve('/invite'));
            }
            await focusStep();
            if (accepted && !accepted.recoveryCodes?.length)
                await loadWorkspace();
        }
        catch (reason) {
            showError(reason);
        }
        finally {
            busy = false;
        }
    }
    async function resume() {
        if (review)
            review = { ...review, action: 'accept' };
        enroll = false;
        signIn = false;
        error = '';
        await focusStep();
    }
    async function loadWorkspace() {
        try {
            if (!accepted)
                return;
            const creationId = creationToResume(accepted);
            if (creationId) {
                await prepareCreationOnboarding(creationId);
                onboardingContext.reset();
            }
            resetBootstrapSession();
            if (!await completeAuthSignIn(undefined, { replaceState: true }, accepted.schoolId))
                error = 'dataState.error';
        }
        catch {
            error = 'dataState.error';
        }
    }
    async function copyCurrentLink() {
        if (typeof window === 'undefined' || !navigator.clipboard)
            return;
        try {
            await navigator.clipboard.writeText(window.location.href);
            copied = true;
        }
        catch {
            copied = false;
        }
    }
    return { terms, get mobileRole() {
            return mobileRole;
        }, get storeUrls() {
            return storeUrls;
        }, get review() {
            return review;
        }, set review(value: typeof review) {
            review = value;
        }, get accepted() {
            return accepted;
        }, set accepted(value: typeof accepted) {
            accepted = value;
        }, get signInContact() {
            return signInContact;
        }, set signInContact(value: typeof signInContact) {
            signInContact = value;
        }, get contactConfirmed() {
            return contactConfirmed;
        }, set contactConfirmed(value: typeof contactConfirmed) {
            contactConfirmed = value;
        }, get authenticatorCode() {
            return authenticatorCode;
        }, set authenticatorCode(value: typeof authenticatorCode) {
            authenticatorCode = value;
        }, get secret() {
            return secret;
        }, set secret(value: typeof secret) {
            secret = value;
        }, get signIn() {
            return signIn;
        }, set signIn(value: typeof signIn) {
            signIn = value;
        }, get enroll() {
            return enroll;
        }, set enroll(value: typeof enroll) {
            enroll = value;
        }, get loading() {
            return loading;
        }, set loading(value: typeof loading) {
            loading = value;
        }, get busy() {
            return busy;
        }, set busy(value: typeof busy) {
            busy = value;
        }, get error() {
            return error;
        }, set error(value: typeof error) {
            error = value;
        }, get copied() {
            return copied;
        }, set copied(value: typeof copied) {
            copied = value;
        }, get heading() {
            return heading;
        }, set heading(value: typeof heading) {
            heading = value;
        }, verify, authorize, resume, loadWorkspace, copyCurrentLink };
}
