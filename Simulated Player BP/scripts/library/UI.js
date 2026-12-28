// UI.js  Minecraft's UI Manager and easier to use.

import { system } from '@minecraft/server';
import { ActionFormData, ModalFormData, MessageFormData } from '@minecraft/server-ui';

/** @typedef {import('@minecraft/server').Player} Player */
/** @typedef {import('@minecraft/server').RawMessage} RawMessage */

/**
 * @typedef {Object} ModalFields
 * @property {('textField'|'dropdown'|'slider'|'toggle')} type The input element type.
 * @property {string} label The text label displayed above the element.
 * @property {string} [placeholder] Placeholder text (Used for 'textField' only).
 * @property {string[]} [options] List of dropdown items (Used for 'dropdown' only).
 * @property {number} [min] Minimum value (Used for 'slider' only).
 * @property {number} [max] Maximum value (Used for 'slider' only).
 * @property {number} [step] Value step interval (Used for 'slider' only).
 * @property {string|number|boolean} [defaultValue] Prefilled or active state element default.
 */

/**
 * @typedef {Object} ActionButton
 * @property {string|RawMessage} text Label printed on the button.
 * @property {string} [icon] Resource path to an image texture icon.
 * @property {function(Player): (void|Promise<void>)} [callback] Function ran when pressed.
 */

export default new class {
    /**
     * Shows a form, retrying for a short while if the player's UI is busy
     * (chat open, another form still closing...).
     */
    async #show(form, player, maxRetries = 40) {
        for (let i = 0; i <= maxRetries; i++) {
            let response;
            try {
                response = await form.show(player);
            } catch (error) {
                if (error?.name === 'FormRejectError' && error?.message === 'Player quit before responding') {
                    return { canceled: true, cancelationReason: 'UserClosed' };
                }
                throw error;
            }
            if (!response.canceled || response.cancelationReason !== 'UserBusy') return response;
            await new Promise((resolve) => system.runTimeout(resolve, 5));
        }
        return { canceled: true };
    }

    /**
     * Shows a confirmation popup with two choices.
     * @param {Player} player The player to show the form to.
     * @param {string} title The title of the window.
     * @param {string} body The text body inside the window.
     * @param {string} [btn1Text="Confirm"] Text for button 1.
     * @param {string} [btn2Text="Cancel"] Text for button 2.
     * @returns {Promise<boolean|null>} Returns true (btn1), false (btn2), or null if closed.
     */
    async message(player, title, body, btn1Text = "Confirm", btn2Text = "Cancel") {
        const form = new MessageFormData()
            .title(title)
            .body(body)
            .button1(btn1Text)
            .button2(btn2Text);

        const response = await this.#show(form, player);
        if (response.canceled) return null;
        return response.selection === 1; // 1 is button1, 0 is button2
    }

    /**
     * Presents an interactive list of buttons executing their callbacks.
     * @param {Player} player Targeted player instance.
     * @param {string | RawMessage} title Main window menu header.
     * @param {string | RawMessage} body Description text paragraph.
     * @param {ActionButton[]} buttons Sequential list of interactive action buttons.
     */
    async action(player, title, body, buttons = []) {
        const form = new ActionFormData()
            .title(title)
            .body(body);

        buttons.forEach(btn => form.button(btn.text, btn.icon));

        const response = await this.#show(form, player);
        if (response.canceled) return;

        const clicked = buttons[response.selection];
        if (clicked && typeof clicked.callback === 'function') {
            await clicked.callback(player);
        }
    }

    /**
     * Shows a data-entry modal form and returns an array of values.
     * Uses the @minecraft/server-ui 2.x option-object signatures.
     * @param {Player} player The player to show the form to.
     * @param {string|RawMessage} title The title of the form.
     * @param {ModalFields[]} fields Array of fields (e.g., { type: 'slider', label: 'Age', min: 1, max: 100 })
     * @returns {Promise<Array<string|number|boolean>|null>} Values in field order, or null if closed.
     */
    async modal(player, title, fields = []) {
        const form = new ModalFormData().title(title);

        fields.forEach(field => {
            switch (field.type) {
                case 'textField':
                    form.textField(
                        field.label,
                        field.placeholder ?? "",
                        { defaultValue: String(field.defaultValue ?? "") }
                    );
                    break;
                case 'dropdown':
                    form.dropdown(
                        field.label,
                        field.options ?? [],
                        { defaultValueIndex: Number(field.defaultValue ?? 0) }
                    );
                    break;
                case 'slider':
                    form.slider(
                        field.label,
                        field.min ?? 0,
                        field.max ?? 10,
                        {
                            valueStep: field.step ?? 1,
                            defaultValue: Number(field.defaultValue ?? field.min ?? 0)
                        }
                    );
                    break;
                case 'toggle':
                    form.toggle(
                        field.label,
                        { defaultValue: Boolean(field.defaultValue ?? false) }
                    );
                    break;
            }
        });

        const response = await this.#show(form, player);
        if (response.canceled) return null;
        return response.formValues;
    }
}