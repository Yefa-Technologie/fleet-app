export function canPairMobile(user) {
  return [user?.role, ...(user?.roles || [])]
    .some(role => role === "SUPER_ADMIN");
}
