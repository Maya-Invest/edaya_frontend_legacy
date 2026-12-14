export function shouldBootstrapAuthOnly(pathname: string): boolean {
	return pathname === '/support'
		|| pathname === '/account/security'
		|| pathname === '/login'
		|| pathname.startsWith('/login/')
		|| pathname === '/invite'
		|| pathname.startsWith('/invite/')
		|| pathname.startsWith('/account_linking/');
}
