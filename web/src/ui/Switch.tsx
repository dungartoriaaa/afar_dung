/** An on/off control: the knob springs across and the track fills with the accent. */
export function Switch(props: { isOn: boolean; label: string; isDisabled?: boolean; onChange: (isOn: boolean) => void }) {
  return (
    <button
      type="button"
      role="switch"
      class="switch"
      aria-checked={props.isOn}
      aria-label={props.label}
      disabled={props.isDisabled}
      onClick={() => props.onChange(!props.isOn)}
    >
      <i aria-hidden="true" />
    </button>
  );
}
