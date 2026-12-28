import { Combobox } from "@base-ui/react/combobox";
import { ChevronDown, Usb } from "lucide-react";
import { formatHex16 } from "@/utils/HexUtils";
import { getHIDDeviceInterfaceLabel } from "@/utils/hidDeviceLabel";

interface Props {
  devices: HIDDevice[];
  onSelect: (device: HIDDevice) => void;
  disabled: boolean;
  connected: boolean;
}

export default function HIDDeviceSelect({ devices, onSelect, disabled, connected }: Props) {
  const options = devices.map((device, index) => ({
    label: [
      device.productName,
      formatHex16(device.vendorId),
      formatHex16(device.productId),
      getHIDDeviceInterfaceLabel(device),
    ].join(" "),
    device,
    index,
  }));
  return (
    <Combobox.Root<(typeof options)[number]>
      items={options}
      value={null}
      disabled={disabled}
      onValueChange={(option) => {
        if (option) onSelect(option.device);
      }}
    >
      <Combobox.InputGroup className="device-filter">
        <Usb size={17} />
        <Combobox.Input
          aria-label="Select device"
          placeholder={connected ? "Switch device" : "Select device"}
        />
        <Combobox.Trigger aria-label="Show devices">
          <ChevronDown size={15} />
        </Combobox.Trigger>
      </Combobox.InputGroup>
      <Combobox.Portal>
        <Combobox.Positioner align="end" sideOffset={6} className="popup-position">
          <Combobox.Popup className="device-popup">
            <Combobox.Empty>
              {devices.length ? "No matching devices" : "Use Connect device to grant access."}
            </Combobox.Empty>
            <Combobox.List>
              {(option: (typeof options)[number]) => (
                <Combobox.Item key={option.index} value={option}>
                  <strong>{option.device.productName || "HID device"}</strong>
                  <small>{option.label.slice(option.device.productName.length)}</small>
                </Combobox.Item>
              )}
            </Combobox.List>
          </Combobox.Popup>
        </Combobox.Positioner>
      </Combobox.Portal>
    </Combobox.Root>
  );
}
