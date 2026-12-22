import { T, useGT } from "gt-react";
import { useHiddenNavigationEntries } from "../../hooks/useHiddenNavigationEntries";
import { SidebarShortcuts } from "../sidebar/SidebarShortcuts";
import { SettingResetButton, SettingsRow } from "./settingsLayout";
import { useSearchableSetting } from "./settingsSearch";

export function SidebarNavigationSettings() {
  const gt = useGT();
  const setting = useSearchableSetting();
  const [hidden, setHidden] = useHiddenNavigationEntries();
  return (
    <SettingsRow
      {...setting("navigation-entries")}
      devicePreference
      description={
        <T>
          Choose which links appear in the sidebar. Settings always stays visible. Saved on this
          device.
        </T>
      }
      resetAction={
        hidden.length > 0 ? (
          <SettingResetButton
            ariaLabel={gt`Show all navigation entries`}
            onClick={() => setHidden([])}
          />
        ) : null
      }
      control={<SidebarShortcuts settings />}
    />
  );
}
