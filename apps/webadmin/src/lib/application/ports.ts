import type { components } from '../api/schema';

type Schema = components['schemas'];

export interface DirectoryPort {
	lookupSchools: (payload: Schema['LookupSchoolsRequest']) => Promise<Schema['LookupSchoolsResponse']>;
	listSchoolsWithOrganizations: (payload: Schema['ListSchoolsWithOrganizationsRequest']) => Promise<Schema['ListSchoolsWithOrganizationsResponse']>;
	listSchools: (payload: Schema['ListSchoolsRequest']) => Promise<Schema['ListSchoolsResponse']>;
	updateSchool: (payload: Schema['UpdateSchoolRequest']) => Promise<Schema['UpdateSchoolResponse']>;
	listOrganizations: (payload: Schema['ListOrganizationsRequest']) => Promise<Schema['ListOrganizationsResponse']>;
	saveOrganization: (payload: Schema['SaveOrganizationRequest']) => Promise<Schema['SaveOrganizationResponse']>;
}

export interface InvitationPort {
	listCreationInvitations: (payload: Schema['ListCreationInvitationsRequest']) => Promise<Schema['ListCreationInvitationsResponse']>;
	issueCreationInvitation: (payload: Schema['IssueCreationInvitationRequest']) => Promise<Schema['IssueCreationInvitationResponse']>;
	actCreationInvitation: (payload: Schema['ActCreationInvitationRequest']) => Promise<Schema['ActCreationInvitationResponse']>;
}

export interface PlatformSettingsPort {
	getSettings: (payload: Schema['GetSettingsRequest']) => Promise<Schema['GetSettingsResponse']>;
	updateSettings: (payload: Schema['UpdateSettingsRequest']) => Promise<Schema['UpdateSettingsResponse']>;
}

export interface SupportPort {
	listSupportCases: (payload: Schema['ListSupportCasesRequest']) => Promise<Schema['ListSupportCasesResponse']>;
	createSupportCase: (payload: Schema['CreateSupportCaseRequest']) => Promise<Schema['CreateSupportCaseResponse']>;
	updateSupportCase: (payload: Schema['UpdateSupportCaseRequest']) => Promise<Schema['UpdateSupportCaseResponse']>;
	replySupportCase: (payload: Schema['ReplySupportCaseRequest']) => Promise<Schema['ReplySupportCaseResponse']>;
	listSupportGrants: (payload: Schema['ListSupportGrantsRequest']) => Promise<Schema['ListSupportGrantsResponse']>;
	requestSupportGrant: (payload: Schema['RequestSupportGrantRequest']) => Promise<Schema['RequestSupportGrantResponse']>;
	decideSupportGrant: (payload: Schema['DecideSupportGrantRequest']) => Promise<Schema['DecideSupportGrantResponse']>;
	readSupport: (payload: Schema['ReadSupportRequest']) => Promise<Schema['ReadSupportResponse']>;
}

export interface OperationsPort {
	listOperations: (payload: Schema['ListOperationsRequest']) => Promise<Schema['ListOperationsResponse']>;
	retryOperation: (payload: Schema['RetryOperationRequest']) => Promise<Schema['RetryOperationResponse']>;
	inspectAccount: (payload: Schema['InspectAccountRequest']) => Promise<Schema['InspectAccountResponse']>;
	revokeAccountSessions: (payload: Schema['RevokeAccountSessionsRequest']) => Promise<Schema['RevokeAccountSessionsResponse']>;
	listNotificationDeliveries: (payload: Schema['ListPlatformNotificationDeliveriesQuery']) => Promise<Schema['NotificationDeliveryListResponse']>;
	inspectNotificationDelivery: (payload: Schema['GetPlatformNotificationDeliveryInspectionQuery']) => Promise<Schema['NotificationDeliveryInspectionResponse']>;
	listActivity: (payload: Schema['ListActivityRequest']) => Promise<Schema['ListActivityResponse']>;
}

export interface IntegrationsPort {
	listIntegrations: (payload: Schema['ListIntegrationsRequest']) => Promise<Schema['ListIntegrationsResponse']>;
	createIntegration: (payload: Schema['CreateIntegrationRequest']) => Promise<Schema['CreateIntegrationResponse']>;
	updateIntegration: (payload: Schema['UpdateIntegrationRequest']) => Promise<Schema['UpdateIntegrationResponse']>;
	rotateIntegration: (payload: Schema['RotateIntegrationRequest']) => Promise<Schema['RotateIntegrationResponse']>;
	revokeIntegration: (payload: Schema['RevokeIntegrationRequest']) => Promise<Schema['RevokeIntegrationResponse']>;
	permissionCatalog: () => Promise<Schema['PermissionCatalogResponse']>;
}

export interface OverviewPort {
	getPlatformOverview: (payload: Schema['GetPlatformOverviewRequest']) => Promise<Schema['GetPlatformOverviewResponse']>;
	getAttention: (payload: Schema['GetAttentionRequest']) => Promise<Schema['GetAttentionResponse']>;
	getMetrics: (payload: Schema['GetMetricsRequest']) => Promise<Schema['GetMetricsResponse']>;
	getDeliveryTrend: (payload: Schema['GetDeliveryTrendRequest']) => Promise<Schema['GetDeliveryTrendResponse']>;
}

export interface OperatorsPort {
	create: (payload: Schema['CreatePlatformUserRequest']) => Promise<Schema['PlatformUserResponse']>;
	list: () => Promise<Schema['PlatformUserResponse'][]>;
	updateOperator: (payload: Schema['UpdateOperatorRequest']) => Promise<Schema['UpdateOperatorResponse']>;
}

export interface PlatformPorts {
	directory: DirectoryPort;
	invitations: InvitationPort;
	settings: PlatformSettingsPort;
	support: SupportPort;
	operations: OperationsPort;
	integrations: IntegrationsPort;
	overview: OverviewPort;
	operators: OperatorsPort;
}
