import type { ProfilePhotoPolicyPort } from '$lib/application/profile-photo-policy';

export function createProfilePhotoPolicy(ports: ProfilePhotoPolicyPort, open: () => boolean) {
 let maxBytes = $state<number>();
let failed = $state(false);
let loading = $state(false);
let version = $state(0);
 $effect(() => {
  const active = open();
const schoolId = ports.authSession.schoolId;
void version;
  let current = true;
maxBytes = undefined;
failed = false;
loading = active;
  if (active) {
void ports.schoolCapabilities({}).then((policy) => {
 if (current && policy.active && policy.schoolId === schoolId)
maxBytes = policy.profilePhotoMaxBytes;
else if (current)
failed = true;
}).catch(() => {
 if (current)
failed = true;
}).finally(() => {
 if (current)
loading = false;
});
}
  return () => {
current = false;
};
 });
 return { get maxBytes() {
return maxBytes;
}, get failed() {
return failed;
}, get loading() {
return loading;
}, retry: () => {
version++;
} };
}
