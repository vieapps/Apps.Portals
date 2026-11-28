import { ChangeDetectionStrategy, Component, OnInit, OnDestroy } from "@angular/core";
import { FormGroup } from "@angular/forms";
import { AppCrypto } from "@app/components/app.crypto";
import { AppEvents } from "@app/components/app.events";
import { AppUtility } from "@app/components/app.utility";
import { PlatformUtility } from "@app/components/app.utility.platform";
import { TrackingUtility } from "@app/components/app.utility.trackings";
import { AppFormsControl, AppFormsControlConfig, AppFormsSegment, AppFormsLookupValue } from "@app/components/forms.objects";
import { AppFormsService } from "@app/components/forms.service";
import { ConfigurationService } from "@app/services/configuration.service";
import { AuthenticationService } from "@app/services/authentication.service";
import { FilesService, FileOptions } from "@app/services/files.service";
import { UsersService } from "@app/services/users.service";
import { PortalsCoreService } from "@app/services/portals.core.service";
import { PortalsCmsService } from "@app/services/portals.cms.service";
import { UserProfile } from "@app/models/user";
import { Organization, Module, ContentType } from "@app/models/portals.core.all";
import { Category, Content } from "@app/models/portals.cms.all";
import { FilesProcessorModalPage } from "@app/controls/common/file.processor.modal.page";
import { DataLookupModalPage } from "@app/controls/portals/data.lookup.modal.page";
import { UsersSelectorModalPage } from "@app/controls/common/user.selector.modal.page";

@Component({
	standalone: false,
	changeDetection: ChangeDetectionStrategy.Eager,
	selector: "page-portals-cms-contents-update",
	templateUrl: "./update.page.html",
	styleUrls: ["./update.page.scss"]
})

export class CmsContentsUpdatePage implements OnInit, OnDestroy {

	constructor(
		private configSvc: ConfigurationService,
		private authSvc: AuthenticationService,
		private filesSvc: FilesService,
		private usersSvc: UsersService,
		private appFormsSvc: AppFormsService,
		private portalsCoreSvc: PortalsCoreService,
		private portalsCmsSvc: PortalsCmsService
	) {
	}

	private organization: Organization;
	private module: Module;
	private contentType: ContentType;
	private category: Category;
	private content: Content;
	private canManage = false;
	private canModerate = false;
	private isAdvancedMode = false;
	private hash = {
		content: "",
		full: ""
	};

	title = {
		page: "Content",
		track: "Content"
	};
	form = new FormGroup<any>({});
	formConfig: Array<AppFormsControlConfig>;
	formSegments = {
		items: undefined as Array<AppFormsSegment>,
		default: "basic",
		current: "basic"
	};
	formControls = new Array<AppFormsControl>();
	processing = false;
	button = {
		save: "Save",
		cancel: "Cancel"
	};

	get color() {
		return this.configSvc.color;
	}

	ngOnInit() {
		this.initializeAsync();
		AppEvents.on(this.portalsCoreSvc.name, info => {
			if (info.args.Object === "CMS.Content" && this.content !== undefined && AppUtility.isNotEmpty(this.content.ID) && this.content.ID === info.args.ID) {
				if (info.args.Type === "Deleted") {
					this.cancel();
				}
				else if (!this.processing) {
					if (info.args.Type === "Updated") {
						if (this.configSvc.isDebug) {
							console.log("<CMS.Content/Edit>: Patch new values (when got update message)\n", this.content.Title, this.content);
						}
						this.patchValues(true);
					}
					else if (info.args.Type === "Thumbnail") {
						if (this.configSvc.isDebug) {
							console.log("<CMS.Content/Edit>: Prepare thumbnail (when got update message)\n", this.content.Title, this.content.thumbnails);
						}
						this.prepareThumbnail();
					}
					else if (info.args.Type === "Attachment") {
						if (this.configSvc.isDebug) {
							console.log("<CMS.Content/Edit>: Prepare attachments (when got update message)\n", this.content.Title, this.content.attachments);
						}
						this.prepareAttachments();
					}
				}
			}
		}, "CMS.Contents:Edit:Refresh");
	}

	ngOnDestroy() {
		AppEvents.off(this.portalsCmsSvc.name, "CMS.Contents:Edit:Refresh");
	}

	private async initializeAsync() {
		await this.appFormsSvc.showLoadingAsync();
		const contentID = this.configSvc.requestParams["ID"];

		if (AppUtility.isNotEmpty(contentID)) {
			this.content = Content.get(contentID);
			if (this.content === undefined) {
				await this.portalsCmsSvc.getContentAsync(contentID, _ => {
					this.content = Content.get(contentID);
					if (this.configSvc.isDebug) {
						console.log("<CMS.Content/Edit>: Query APIs for the content", this.content);
					}
				}, undefined, true);
			}
		}

		if (this.content !== undefined && !!this.configSvc.queryParams["prepare"]) {
			await this.portalsCoreSvc.getOrganizationAsync(this.content.SystemID, () => {
				this.organization = Organization.get(this.content.SystemID);
				this.portalsCoreSvc.setActiveOrganization(this.organization);
				if (this.configSvc.isDebug) {
					console.log("<CMS.Content/Edit>: Get and set the active organization", this.organization);
				}
			}, undefined, true);
			await this.portalsCoreSvc.getModuleAsync(this.content.RepositoryID, () => {
				this.module = Module.get(this.content.RepositoryID);
				this.portalsCoreSvc.setActiveModule(this.module);
				if (this.configSvc.isDebug) {
					console.log("<CMS.Content/Edit>: Get and set the active module", this.module);
				}
			}, undefined, true);
			await this.portalsCoreSvc.getContentTypeAsync(this.content.RepositoryEntityID, () => {
				this.contentType = ContentType.get(this.content.RepositoryEntityID);
				if (this.configSvc.isDebug) {
					console.log("<CMS.Content/Edit>: Get the content-type", this.contentType);
				}
			}, undefined, true);
			await this.portalsCmsSvc.getCategoryAsync(this.content.CategoryID, () => {
				this.category = Category.get(this.content.CategoryID);
				if (this.configSvc.isDebug) {
					console.log("<CMS.Content/Edit>: Get the category", this.category);
				}
			}, undefined, true);
		}

		this.contentType = this.content !== undefined
			? this.content.contentType
			: ContentType.get(this.configSvc.requestParams["RepositoryEntityID"] || this.configSvc.requestParams["ContentTypeID"]);

		this.organization = this.content !== undefined
			? this.content.organization
			: this.contentType !== undefined
				? Organization.get(this.contentType.SystemID)
				: await this.portalsCoreSvc.getActiveOrganizationAsync();

		this.title.track = await this.configSvc.getResourceAsync(`portals.cms.contents.title.${this.content !== undefined && AppUtility.isNotEmpty(this.content.ID) ? "update" : "create"}`);
		if (this.organization === undefined) {
			this.trackAsync(`${this.title.track} | Invalid Organization`, "Check").then(() =>  this.appFormsSvc.hideLoadingAsync());
			this.cancel(await this.configSvc.getResourceAsync("portals.organizations.list.invalid"), "/portals/core/organizations/list/all");
			return;
		}

		if (this.contentType === undefined) {
			await this.portalsCoreSvc.getOrganizationAsync(this.organization.ID, undefined, undefined, true);
			this.contentType = this.content !== undefined
				? this.content.contentType
				: ContentType.get(this.configSvc.requestParams["RepositoryEntityID"] || this.configSvc.requestParams["ContentTypeID"]);
			if (this.contentType === undefined) {
				this.trackAsync(`${this.title.track} | Invalid Content Type`, "Check").then(() => this.appFormsSvc.hideLoadingAsync());
				this.cancel(await this.configSvc.getResourceAsync("portals.contenttypes.list.invalid"), "/portals/core/content.types/list/all");
				return;
			}
		}

		this.module = Module.get(this.contentType.RepositoryID);
		this.category = this.content !== undefined ? this.content.category : Category.get(this.configSvc.requestParams["CategoryID"]);

		const privileges = this.category !== undefined ? this.category.Privileges : this.contentType !== undefined ? this.contentType.Privileges : this.module.Privileges;
		this.canManage = this.portalsCoreSvc.canManageOrganization(this.organization);
		this.canModerate = this.portalsCoreSvc.canModerateOrganization(this.organization) || this.authSvc.isModerator(this.portalsCoreSvc.name, "Content", privileges);
		let canUpdate = this.canModerate || this.authSvc.isEditor(this.portalsCoreSvc.name, "Content", privileges);
		if (!canUpdate && this.content !== undefined && (AppUtility.isEquals(this.content.Status, "Draft") || AppUtility.isEquals(this.content.Status, "Pending"))) {
			canUpdate = AppUtility.isEquals(this.content.CreatedID, this.configSvc.getAccount().id);
		}

		if (!canUpdate) {
			this.trackAsync(`${this.title.track} | No Permission`, "Check").then(() => this.appFormsSvc.showToastAsync("Hmmmmmm...."));
			this.appFormsSvc.hideLoadingAsync(() => this.configSvc.navigateBackAsync());
			return;
		}

		this.content = this.content || new Content(this.organization.ID, this.module.ID, this.contentType.ID, this.category !== undefined ? this.category.ID : undefined, new Date());
		this.configSvc.appTitle = this.title.page = this.title.track + (AppUtility.isNotEmpty(this.content.ID) ? ` [${this.content.Title}]` : "");

		this.button = {
			save: await this.configSvc.getResourceAsync(`common.buttons.${(AppUtility.isNotEmpty(this.content.ID) ? "save" : "create")}`),
			cancel: await this.configSvc.getResourceAsync("common.buttons.cancel")
		};

		this.isAdvancedMode = (this.canManage || this.canModerate) && AppUtility.isNotEmpty(this.content.ID) && !!this.configSvc.requestParams["AdvancedMode"];
		this.formSegments.items = await this.getFormSegmentsAsync();
		this.formConfig = await this.getFormControlsAsync();
		this.trackAsync(this.title.track);
		this.portalsCoreSvc.setActiveOrganization(this.content.organization);
	}

	private async getFormSegmentsAsync(onCompleted?: (formSegments: Array<AppFormsSegment>) => void) {
		const formSegments = [
			new AppFormsSegment("management", await this.configSvc.getResourceAsync("portals.cms.contents.update.segments.management")),
			new AppFormsSegment("basic", await this.configSvc.getResourceAsync("portals.cms.contents.update.segments.basic")),
			new AppFormsSegment("related", await this.configSvc.getResourceAsync("portals.cms.contents.update.segments.related"))
		];
		if (AppUtility.isNotEmpty(this.content.ID)) {
			formSegments.push(new AppFormsSegment("attachments", await this.configSvc.getResourceAsync("files.attachments.segment")));
		}
		if (onCompleted !== undefined) {
			onCompleted(formSegments);
		}
		return formSegments;
	}

	private async getFormControlsAsync(onCompleted?: (formConfig: Array<AppFormsControlConfig>) => void) {
		let formConfig: Array<AppFormsControlConfig> = await this.configSvc.getDefinitionAsync(this.portalsCoreSvc.name, "cms.content", undefined, { "x-content-type-id": this.contentType.ID });
		if (formConfig === undefined || !!!formConfig.length) {
			this.appFormsSvc.showAlertAsync(undefined, await this.appFormsSvc.getResourceAsync("portals.common.emptyDefinition"), undefined, () => this.configSvc.navigateBackAsync());
			return;
		}

		formConfig = this.isAdvancedMode ? AppUtility.clone(formConfig) : formConfig;

		let control = formConfig.find(ctrl => ctrl.Name === "Status");
		this.portalsCoreSvc.prepareApprovalStatusControl(control);
		if (!this.canModerate) {
			control.Options.Disabled = true;
		}

		control = formConfig.find(ctrl => ctrl.Name === "CategoryID");
		control.Extras = { LookupDisplayValues: this.category !== undefined ? [{ Value: this.category.ID, Label: this.category.FullTitle }] : undefined };
		const categoryContentType = this.module.defaultContentTypeOfCategory;
		this.portalsCmsSvc.setLookupOptions(control.Options.LookupOptions, DataLookupModalPage, categoryContentType, false, true, options => {
			options.OnDelete = (_, formControl) => {
				formControl.setValue(undefined);
				formControl.lookupDisplayValues = undefined;
			};
			options.ModalOptions.OnDismiss = async (data, formControl) => {
				if (AppUtility.isArray(data, true) && data[0].ID !== formControl.value) {
					const category = Category.get(data[0].ID);
					formControl.setValue(category.ID);
					formControl.lookupDisplayValues = [{ Value: category.ID, Label: category.FullTitle }];
				}
			};
			options.ModalOptions.ComponentProps.preProcess = (categories: Array<any>) => this.portalsCmsSvc.processCategories(categories, true);
		});

		const otherCategories = new Array<AppFormsLookupValue>();
		if (AppUtility.isArray(this.content.OtherCategories, true)) {
			await Promise.all(this.content.OtherCategories.map(async id => {
				let category = Category.get(id);
				if (category === undefined) {
					await this.portalsCmsSvc.getCategoryAsync(id, _ => category = Category.get(id), undefined, true);
				}
				if (category !== undefined) {
					otherCategories.push({ Value: category.ID, Label: category.FullTitle });
				}
			}));
		}

		control = formConfig.find(ctrl => AppUtility.isEquals(ctrl.Name, "OtherCategories"));
		control.Extras = { LookupDisplayValues: otherCategories.length > 0 ? otherCategories.sortBy("Label") : undefined };
		this.portalsCmsSvc.setLookupOptions(control.Options.LookupOptions, DataLookupModalPage, categoryContentType, true, true, options => {
			options.OnDelete = (data, formControl) => {
				const lookupDisplayValues = formControl.lookupDisplayValues;
				data.forEach(id => lookupDisplayValues.removeAt(lookupDisplayValues.findIndex(item => item.Value === id)));
				formControl.setValue(lookupDisplayValues.sortBy("Label").map(item => item.Value));
				formControl.lookupDisplayValues = lookupDisplayValues;
			};
			options.ModalOptions.OnDismiss = (data, formControl) => {
				if (AppUtility.isArray(data, true)) {
					const lookupDisplayValues = formControl.lookupDisplayValues;
					(data as Array<any>).forEach(info => {
						const category = Category.get(info.ID);
						if (category !== undefined && lookupDisplayValues.findIndex(item => item.Value === category.ID) < 0) {
							lookupDisplayValues.push({ Value: category.ID, Label: category.FullTitle });
						}
					});
					formControl.setValue(lookupDisplayValues.sortBy("Label").map(item => item.Value));
					formControl.lookupDisplayValues = lookupDisplayValues;
				}
			};
			options.ModalOptions.ComponentProps.preProcess = (categories: Array<any>) => this.portalsCmsSvc.processCategories(categories, true);
		});

		control = formConfig.find(ctrl => AppUtility.isEquals(ctrl.Name, "StartDate"));
		if (control !== undefined) {
			control.Required = true;
		}

		control = formConfig.find(ctrl => AppUtility.isEquals(ctrl.Name, "EndDate"));
		if (control !== undefined) {
			control.Required = false;
		}

		control = formConfig.find(ctrl => AppUtility.isEquals(ctrl.Name, "PublishedTime"));
		if (control !== undefined) {
			control.Required = false;
		}

		control = formConfig.find(ctrl => AppUtility.isEquals(ctrl.Name, "AllowComments"));
		if (control !== undefined) {
			control.Options.Type = "toggle";
			control.Hidden = !this.contentType.AllowComments;
		}

		control = formConfig.find(ctrl => AppUtility.isEquals(ctrl.Name, "Summary"));
		if (control !== undefined) {
			control.Options.Rows = 5;
		}

		control = formConfig.find(ctrl => AppUtility.isEquals(ctrl.Name, "SourceURL"));
		if (control !== undefined) {
			control.Options.Icon = {
				Name: "globe",
				Fill: "clear",
				Color: "medium",
				Slot: "end",
				OnClick: (_, formControl) => PlatformUtility.openURL(formControl.value)
			};
		}

		if (this.isAdvancedMode) {
			formConfig.filter(ctrl => ctrl.Type === "TextEditor").forEach(ctrl => {
				ctrl.Type = "TextArea";
				ctrl.Options.Rows = 30;
			});
			if (this.canManage) {
				control = formConfig.find(ctrl => AppUtility.isEquals(ctrl.Name, "LastModified"));
				if (control !== undefined) {
					control.Hidden = false;
					control.Required = true;
					control.Segment = "management";
					control.Options.Label = await this.appFormsSvc.getResourceAsync("portals.cms.common.advanced.controls.LastModified.label");
					control.Options.Description = await this.appFormsSvc.getResourceAsync("portals.cms.common.advanced.controls.LastModified.description");
					control.Options.DatePickerOptions.AllowTimes = true;
				}
				control = formConfig.find(ctrl => AppUtility.isEquals(ctrl.Name, "LastModifiedID"));
				if (control !== undefined) {
					let user: UserProfile;
					if (AppUtility.isNotEmpty(this.content.LastModifiedID)) {
						user = UserProfile.get(this.content.LastModifiedID);
						if (user === undefined) {
							await this.usersSvc.getProfileAsync(this.content.LastModifiedID, _ => user = UserProfile.get(this.content.LastModifiedID), undefined, true);
						}
					}
					control.Hidden = false;
					control.Required = true;
					control.Segment = "management";
					control.Type = "Lookup";
					control.Extras = { LookupDisplayValues: user !== undefined ? [{ Value: user.ID, Label: user.Name }] : undefined };
					control.Options.Label = await this.appFormsSvc.getResourceAsync("portals.cms.common.advanced.controls.LastModifiedID.label");
					control.Options.Description = await this.appFormsSvc.getResourceAsync("portals.cms.common.advanced.controls.LastModifiedID.description");
					control.Options.LookupOptions = {
						Multiple: false,
						AllowDelete: false,
						ModalOptions: {
							Component: UsersSelectorModalPage,
							ComponentProps: { multiple: false },
							OnDismiss: (data, formControl) => {
								if (AppUtility.isArray(data, true) && data[0] !== formControl.value) {
									const profile = UserProfile.get(data[0]);
									formControl.setValue(profile.ID);
									formControl.lookupDisplayValues = [{ Value: profile.ID, Label: profile.Name }];
								}
							}
						}
					};
				}
			}
		}
		else {
			const linkSelectorOptions = {
				content: {
					label: await this.appFormsSvc.getResourceAsync("portals.cms.common.links.content"),
					sortBy: { StartDate: "Descending", PublishedTime: "Descending" },
					preProcess: (contents: Array<any>) => contents.forEach(data => {
						const content = Content.update(data);
						if (content.category === undefined) {
							this.portalsCmsSvc.getCategoryAsync(content.CategoryID, _ => {
								const category = Category.get(content.CategoryID);
								if (category !== undefined) {
									this.portalsCmsSvc.fetchCategoryDesktops(category);
								}
							});
						}
					})
				},
				file: {
					label: await this.appFormsSvc.getResourceAsync("portals.cms.common.links.file")
				}
			};
			const linkSelector = this.portalsCmsSvc.getLinkSelector(this.content, DataLookupModalPage, linkSelectorOptions);
			const mediaSelector = this.portalsCmsSvc.getMediaSelector(this.content, await this.appFormsSvc.getResourceAsync("portals.cms.common.links.media"));
			formConfig.filter(ctrl => ctrl.Type === "TextEditor").forEach(ctrl => {
				ctrl.Extras["ckEditorLinkSelector"] = linkSelector;
				ctrl.Extras["ckEditorMediaSelector"] = mediaSelector;
				ctrl.Extras["ckEditorSimpleUpload"] = AppUtility.isNotEmpty(this.content.ID) ? this.portalsCmsSvc.getFileHeaders(this.content) : undefined;
				ctrl.Extras["ckEditorTrustedHosts"] = [this.portalsCoreSvc.activeOrganization.FakeFilesHttpURI || ""];
			});
		}

		control = formConfig.find(ctrl => AppUtility.isEquals(ctrl.Name, "Details"));
		control.Extras["ckEditorPageBreakIsAvailable"] = true;

		const relateds = new Array<AppFormsLookupValue>();
		if (AppUtility.isArray(this.content.Relateds, true)) {
			await Promise.all(this.content.Relateds.map(async id => {
				let content = Content.get(id);
				if (content === undefined) {
					await this.portalsCmsSvc.getContentAsync(id, _ => content = Content.get(id), undefined, true);
				}
				if (content !== undefined) {
					relateds.push({ Value: content.ID, Label: content.Title });
				}
			}));
		}

		control = formConfig.find(ctrl => AppUtility.isEquals(ctrl.Name, "Relateds"));
		control.Extras = { LookupDisplayValues: relateds.length > 0 ? relateds : undefined };
		this.portalsCmsSvc.setLookupOptions(control.Options.LookupOptions, DataLookupModalPage, this.contentType, true, false, options => {
			options.OnDelete = (data, formControl) => {
				const lookupDisplayValues = formControl.lookupDisplayValues;
				data.forEach(id => lookupDisplayValues.removeAt(lookupDisplayValues.findIndex(item => item.Value === id)));
				formControl.setValue(lookupDisplayValues.map(item => item.Value));
				formControl.lookupDisplayValues = lookupDisplayValues;
			};
			options.ModalOptions.OnDismiss = (data, formControl) => {
				if (AppUtility.isArray(data, true)) {
					const lookupDisplayValues = formControl.lookupDisplayValues;
					(data as Array<any>).forEach(info => {
						const content = Content.get(info.ID);
						if (content !== undefined && lookupDisplayValues.findIndex(item => item.Value === content.ID) < 0) {
							lookupDisplayValues.push({ Value: content.ID, Label: content.Title });
						}
					});
					formControl.setValue(lookupDisplayValues.map(item => item.Value));
					formControl.lookupDisplayValues = lookupDisplayValues;
				}
			};
			options.ModalOptions.ComponentProps.excludedIDs = AppUtility.isNotEmpty(this.content.ID) ? [this.content.ID] : undefined;
			options.ModalOptions.ComponentProps.sortBy = { StartDate: "Descending", PublishedTime: "Descending" };
			options.ModalOptions.ComponentProps.preProcess = (contents: Array<any>) => contents.forEach(data => {
				const content = Content.update(data);
				if (content.category === undefined) {
					this.portalsCmsSvc.getCategoryAsync(content.CategoryID, _ => {
						const category = Category.get(content.CategoryID);
						if (category !== undefined) {
							this.portalsCmsSvc.fetchCategoryDesktops(category);
						}
					});
				}
			});
		});

		control = formConfig.find(ctrl => AppUtility.isEquals(ctrl.Name, "ExternalRelateds"));
		control.SubControls.Controls[0].SubControls.Controls.find(ctrl => AppUtility.isEquals(ctrl.Name, "Summary")).Options.Rows = 2;
		control.SubControls.Controls[0].SubControls.Controls.find(ctrl => AppUtility.isEquals(ctrl.Name, "URL")).Options.Icon = {
			Name: "globe",
			Fill: "clear",
			Color: "medium",
			Slot: "end",
			OnClick: (_, formControl) => PlatformUtility.openURL(formControl.value)
		};

		if (AppUtility.isArray(this.content.ExternalRelateds, true) && this.content.ExternalRelateds.length > 1) {
			while (control.SubControls.Controls.length <= this.content.ExternalRelateds.length) {
				control.SubControls.Controls.push(this.appFormsSvc.cloneControl(control.SubControls.Controls[0], ctrl => {
					ctrl.Name = `${control.Name}_${control.SubControls.Controls.length}`;
					ctrl.Order = control.SubControls.Controls.length;
				}));
			}
		}
		control.SubControls.Controls.forEach((ctrl, index) => ctrl.Options.Label = `#${index + 1}`);

		control = formConfig.find(ctrl => AppUtility.isEquals(ctrl.Name, "Title"));
		control.Options.AutoFocus = true;

		if (AppUtility.isNotEmpty(this.content.ID)) {
			formConfig.push(
				this.filesSvc.getThumbnailFormControl("Thumbnails", "attachments", true, true, controlConfig => controlConfig.Options.FilePickerOptions.OnDelete = (_, formControl) => {
					formControl.setValue({ current: AppUtility.isObject(formControl.value, true) ? formControl.value.current : undefined, new: undefined, identity: AppUtility.isObject(formControl.value, true) ? formControl.value.identity : undefined }, { onlySelf: true });
					this.hash.full = AppCrypto.hash(this.form.value);
				}),
				this.filesSvc.getAttachmentsFormControl("Attachments", "attachments", await this.appFormsSvc.getResourceAsync("files.attachments.label"), false, true, true, FilesProcessorModalPage),
				this.portalsCmsSvc.getUploadFormControl(this.content, "attachments"),
				this.portalsCmsSvc.getPermanentLinkFormControl(this.content, "management"),
				this.portalsCoreSvc.getAuditFormControl(this.content, "management"),
				this.appFormsSvc.getButtonControls("management", {
					Name: "Delete",
					Label: "{{portals.cms.contents.update.buttons.delete}}",
					OnClick: () => this.delete(),
					Options: {
						Fill: "clear",
						Color: "danger",
						Css: "ion-float-end",
						Icon: {
							Name: "trash",
							Slot: "start"
						}
					}
				})
			);
		}
		else {
			control.Options.OnBlur = (_, formControl) => this.form.controls.Alias.setValue(AppUtility.toANSI(formControl.value, true), { onlySelf: true });
			formConfig.push(this.filesSvc.getThumbnailFormControl("Thumbnails", "basic", true, true));
		}

		formConfig.forEach((ctrl, index) => ctrl.Order = index);
		if (AppUtility.isNotEmpty(this.content.ID)) {
			formConfig.insert({
				Name: "RepositoryEntity",
				Type: "Text",
				Segment: "management",
				Extras: { Text: this.contentType !== undefined ? this.contentType.Title : "" },
				Options: {
					Label: "{{portals.cms.contents.list.current}}",
					ReadOnly: true
				}
			}, formConfig.findIndex(ctrl => ctrl.Name === "Audits") + 1);
			control = formConfig.find(ctrl => AppUtility.isEquals(ctrl.Name, "ID"));
			control.Order = formConfig.find(ctrl => ctrl.Name === "Audits").Order + 1;
			control.Segment = "management";
			control.Hidden = false;
			control.Options.Label = "{{common.audits.identity}}";
			control.Options.ReadOnly = true;
		}
		else {
			formConfig.insert({
				Name: "RepositoryEntity",
				Type: "Text",
				Segment: "management",
				Extras: { Text: this.contentType !== undefined ? this.contentType.Title : "" },
				Options: {
					Label: "{{portals.cms.contents.list.current}}",
					ReadOnly: true
				}
			}, formConfig.findIndex(ctrl => ctrl.Name === "ID"));
		}

		if (onCompleted !== undefined) {
			onCompleted(formConfig);
		}

		return formConfig;
	}

	onFormInitialized() {
		this.patchValues();
		this.hash.content = this.hash.full = AppCrypto.hash(this.form.value);
		this.appFormsSvc.hideLoadingAsync(() => {
			if (AppUtility.isNotEmpty(this.content.ID)) {
				if (this.content.thumbnails !== undefined && this.content.thumbnails.length > 0) {
					this.prepareThumbnail();
					this.hash.full = AppCrypto.hash(this.form.value);
					if (this.configSvc.isDebug) {
						console.log("<CMS.Content/Thumbnails>: Edit a content", this.hash.content, this.hash.full);
					}
				}
				else {
					this.filesSvc.searchThumbnailsAsync(this.portalsCmsSvc.getFileOptions(this.content), thumbnails => this.content.updateThumbnails(thumbnails, () => {
						this.prepareThumbnail();
						this.hash.full = AppCrypto.hash(this.form.value);
						if (this.configSvc.isDebug) {
							console.log("<CMS.Content/Thumbnails/Search>: Edit a content", this.hash.content, this.hash.full);
						}
					}));
				}
				if (this.content.attachments !== undefined) {
					this.prepareAttachments();
					this.hash.full = AppCrypto.hash(this.form.value);
					if (this.configSvc.isDebug) {
						console.log("<CMS.Content/Attachments>: Edit a content", this.hash.content, this.hash.full);
					}
				}
				else {
					this.filesSvc.searchAttachmentsAsync(this.portalsCmsSvc.getFileOptions(this.content), attachments => {
						this.content.updateAttachments(attachments);
						this.prepareAttachments();
						this.hash.full = AppCrypto.hash(this.form.value);
						if (this.configSvc.isDebug) {
							console.log("<CMS.Content/Attachments/Search>: Edit a content", this.hash.content, this.hash.full);
						}
					});
				}
			}
			if (this.configSvc.isDebug) {
				console.log("<CMS.Content/Edit>: Edit a content\n", this.content.Title, this.content, this.category, this.category !== undefined ? this.category.Privileges : this.contentType !== undefined ? this.contentType.Privileges : this.module.Privileges, this.canModerate, this.configSvc.requestParams, this.hash.content, this.hash.full);
			}
		});
	}

	private patchValues(doUpdateTextEditors: boolean = false) {
		this.form.patchValue(AppUtility.clone(this.content, ["Privileges", "TotalVersions", "Versions", "ansiTitle", "_routerParams", "_attachments", "_thumbnails", "_thumbnailURI"], ["StartDate", "EndDate", "PublishedTime"], content => Content.normalizeClonedProperties(this.content, content, () => {
			content.StartDate = AppUtility.toIsoDate(this.content.StartDate);
			content.EndDate = AppUtility.toIsoDate(this.content.EndDate);
			content.PublishedTime = AppUtility.toIsoDateTime(this.content.PublishedTime, true);
			content.Details = this.portalsCmsSvc.normalizeTempTokens(content.Details, this.authSvc.getTempToken(this.content.Privileges));
			if (this.isAdvancedMode && this.canManage) {
				content.LastModified = AppUtility.toIsoDateTime(this.content.LastModified, true);
			}
		})));
		if (doUpdateTextEditors) {
			this.formControls.filter(ctrl => ctrl.Type === "TextEditor").forEach(ctrl => {
				if (ctrl.controlRef !== undefined) {
					ctrl.controlRef.ckEditorSetData(this.content[ctrl.Name]);
				}
				else {
					AppUtility.invoke(() => {
						if (ctrl.controlRef !== undefined) {
							ctrl.controlRef.ckEditorSetData(this.content[ctrl.Name]);
						}
					}, 1234);
				}
			});
		}
	}

	private prepareThumbnail() {
		this.filesSvc.prepareThumbnailFormControl(this.formControls.find(ctrl => ctrl.Name === "Thumbnails"), this.content.thumbnails);
	}

	private prepareAttachments() {
		this.filesSvc.prepareAttachmentsFormControl(this.formControls.find(ctrl => ctrl.Name === "Attachments"), this.content.attachments);
	}

	save() {
		this.processing = true;
		this.appFormsSvc.showLoadingAsync(this.title.track).then(() => {
			if (this.appFormsSvc.validate(this.form)) {
				const hash = {
					full: AppCrypto.hash(this.form.value),
					content: ""
				};
				if (this.hash.full === hash.full) {
					this.appFormsSvc.hideLoadingAsync(() => this.configSvc.navigateBackAsync());
				}
				else {
					const content = this.form.value;
					delete content["Thumbnails"];
					delete content["Attachments"];
					delete content["Upload"];

					content.StartDate = AppUtility.toStrDate(content.StartDate);
					content.EndDate = AppUtility.toStrDate(content.EndDate);
					content.PublishedTime = AppUtility.toIsoDateTime(content.PublishedTime, true);
					content.Details = this.portalsCmsSvc.normalizeTempTokens(content.Details, this.authSvc.getTempToken(this.content.Privileges), false);

					const thumbnail = (this.formControls.find(ctrl => ctrl.Name === "Thumbnails") || {}).value;
					const thumbnailBase64 = thumbnail !== undefined && AppUtility.isObject(thumbnail, true) ? thumbnail.new : undefined;
					const uploadThumbnailAsync = thumbnailBase64 !== undefined ? async (options?: FileOptions) => {
						if (this.configSvc.isDebug) {
							console.log("<CMS.Content/Edit>: Upload thumbnail", this.hash.content, hash.content, thumbnail);
						}
						options = options || this.portalsCmsSvc.getFileOptions(this.content);
						options.Extras["x-attachment-id"] = thumbnail.identity;
						await this.filesSvc.uploadThumbnailAsync(
							thumbnailBase64,
							options,
							data => this.trackAsync(this.title.track, "Upload", "Thumbnail").then(this.configSvc.isDebug ? () => console.log("<CMS.Content/Edit>: Upload thumbnail successful", data) : () => {}),
							error => console.error("<CMS.Content/Edit>: Error occurred while uploading thumbnail", error)
						);
					} : () => AppUtility.promise;

					const headers = {} as { [header: string]: string };
					if (this.isAdvancedMode && this.canManage) {
						headers["x-advanced-update"] = "true";
					}

					hash.content = AppCrypto.hash(content);
					if (this.configSvc.isDebug) {
						console.log(`<CMS.Content/Edit>: ${AppUtility.isNotEmpty(content.ID) ? "Update" : "Create"} a content ${thumbnailBase64 !== undefined ? "(with thumbnail)" : ""}\n`, content.Title, content, this.hash.content, hash.content);
					}

					if (AppUtility.isNotEmpty(content.ID)) {
						uploadThumbnailAsync().then(async () => {
							if (this.hash.content === hash.content) {
								if (thumbnailBase64 !== undefined) {
									await Promise.all([
										this.portalsCmsSvc.refreshContentAsync(content.ID),
										this.trackAsync(this.title.track, "Upload", "Thumbnail"),
										this.appFormsSvc.showToastAsync(await this.configSvc.getResourceAsync("portals.cms.contents.update.messages.success.update")),
									]);
								}
								this.appFormsSvc.hideLoadingAsync(() => this.configSvc.navigateBackAsync());
							}
							else {
								await this.portalsCmsSvc.updateContentAsync(
									content,
									async () => await Promise.all([
										this.trackAsync(this.title.track, "Update"),
										this.appFormsSvc.showToastAsync(await this.configSvc.getResourceAsync("portals.cms.contents.update.messages.success.update")),
										this.appFormsSvc.hideLoadingAsync(() => this.configSvc.navigateBackAsync())
									]),
									error => this.trackAsync(this.title.track, "Update").then(() => this.appFormsSvc.showErrorAsync(error)).then(() => this.processing = false),
									headers,
									this.configSvc.appConfig.app.query.preferXHR || (content.Details as string || "").length > this.configSvc.appConfig.app.query.large
								);
							}
						});
					}
					else {
						this.portalsCmsSvc.createContentAsync(
							content,
							async data => {
								await uploadThumbnailAsync(this.portalsCmsSvc.getFileOptions(Content.get((AppUtility.isArray(data.Objects) ? data.Objects.first() : data).ID)));
								await Promise.all([
									this.trackAsync(this.title.track),
									this.appFormsSvc.showToastAsync(await this.configSvc.getResourceAsync("portals.cms.contents.update.messages.success.new")),
									this.appFormsSvc.hideLoadingAsync(() => this.configSvc.navigateBackAsync())
								]);
							},
							error => this.trackAsync(this.title.track).then(() => this.appFormsSvc.showErrorAsync(error)).then(() => this.processing = false),
							this.configSvc.appConfig.app.query.preferXHR || (content.Details as string || "").length > this.configSvc.appConfig.app.query.large
						);
					}
				}
			}
			else {
				this.appFormsSvc.hideLoadingAsync();
				this.processing = false;
			}
		});
	}

	delete() {
		AppUtility.invoke(async () => {
			const title = await this.configSvc.getResourceAsync("portals.cms.contents.update.buttons.delete");
			const button = await this.configSvc.getResourceAsync("portals.cms.contents.update.buttons.remove");
			const confirm = await this.configSvc.getResourceAsync("portals.cms.contents.update.messages.confirm.delete");
			const success = await this.configSvc.getResourceAsync("portals.cms.contents.update.messages.success.delete");
			this.appFormsSvc.showConfirmAsync(
				confirm,
				() => this.appFormsSvc.showLoadingAsync(title).then(() => this.portalsCmsSvc.deleteContentAsync(
					this.content.ID,
					_ => this.trackAsync(title, "Delete")
						.then(() => this.appFormsSvc.showToastAsync(success))
						.then(() => this.appFormsSvc.hideLoadingAsync(() => this.configSvc.navigateBackAsync())),
					error => this.trackAsync(title, "Delete").then(() => this.appFormsSvc.showErrorAsync(error))
				)),
				button,
				"{{default}}"
			);
		});
	}

	cancel(message?: string, url?: string) {
		this.processing = true;
		if (message === undefined && this.hash.full === AppCrypto.hash(this.form.value)) {
			this.processing = false;
			this.trackAsync(this.title.track, "Cancel").then(() => this.configSvc.navigateBackAsync(url));
		}
		else {
			this.processing = false;
			AppUtility.invoke(async () => this.appFormsSvc.showConfirmAsync(
				message || await this.configSvc.getResourceAsync(`portals.cms.contents.update.messages.confirm.${AppUtility.isNotEmpty(this.content.ID) ? "cancel" : "new"}`),
				() => this.trackAsync(this.title.track, "Cancel").then(() => this.configSvc.navigateBackAsync(url)),
				undefined,
				message === undefined ? "{{default}}" : undefined
			));
		}
	}

	private trackAsync(title: string, action?: string, category?: string) {
		return TrackingUtility.trackAsync({ title: title, category: category || "Content", action: action || (this.content !== undefined && AppUtility.isNotEmpty(this.content.ID) ? "Edit" : "Create") });
	}

}
