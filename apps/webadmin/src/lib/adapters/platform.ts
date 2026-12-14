import type { SchoolClient } from '@maya-invest/edaya-api-client';
import type { components } from '../api/schema';
import type { PlatformPorts } from '../application/ports';

export function platformPorts(client: SchoolClient<components['schemas']>): PlatformPorts {
	const { platformUsers: api } = client;
	return {
		directory: {
			lookupSchools: api.lookupSchools,
			listSchoolsWithOrganizations: api.listSchoolsWithOrganizations,
			listSchools: api.listSchools,
			updateSchool: api.updateSchool,
			listOrganizations: api.listOrganizations,
			saveOrganization: api.saveOrganization,
		},
		invitations: {
			listCreationInvitations: api.listCreationInvitations,
			issueCreationInvitation: api.issueCreationInvitation,
			actCreationInvitation: api.actCreationInvitation,
		},
		settings: {
			getSettings: api.getSettings,
			updateSettings: api.updateSettings,
		},
		support: {
			listSupportCases: api.listSupportCases,
			createSupportCase: api.createSupportCase,
			updateSupportCase: api.updateSupportCase,
			replySupportCase: api.replySupportCase,
			listSupportGrants: api.listSupportGrants,
			requestSupportGrant: api.requestSupportGrant,
			decideSupportGrant: api.decideSupportGrant,
			readSupport: api.readSupport,
		},
		operations: {
			listOperations: api.listOperations,
			retryOperation: api.retryOperation,
			inspectAccount: api.inspectAccount,
			revokeAccountSessions: api.revokeAccountSessions,
			listNotificationDeliveries: api.listNotificationDeliveries,
			inspectNotificationDelivery: api.inspectNotificationDelivery,
			listActivity: api.listActivity,
		},
		integrations: {
			listIntegrations: api.listIntegrations,
			createIntegration: api.createIntegration,
			updateIntegration: api.updateIntegration,
			rotateIntegration: api.rotateIntegration,
			revokeIntegration: api.revokeIntegration,
			permissionCatalog: client.authorization.permissionCatalog,
		},
		overview: {
			getPlatformOverview: api.getPlatformOverview,
			getAttention: api.getAttention,
			getMetrics: api.getMetrics,
			getDeliveryTrend: api.getDeliveryTrend,
		},
		operators: {
			create: api.create,
			list: api.list,
			updateOperator: api.updateOperator,
		},
	};
}
