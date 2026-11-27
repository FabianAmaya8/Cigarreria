/* Normaliza nombres para comparar duplicados (sin tildes, mayúsculas ni espacios extra) */
export const normalizar = (texto = "") =>
    String(texto)
        .trim()
        .toLowerCase()
        .normalize("NFD")
        .replace(/[\u0300-\u036f]/g, "")
        .replace(/\s+/g, " ");

/* Estilos compartidos para los react-select del módulo (usan variables de ambos temas) */
export const estilosSelect = {
    control: (base, state) => ({
        ...base,
        backgroundColor: "var(--input-bg)",
        borderColor: state.isFocused ? "var(--rojo-500)" : "var(--input-border)",
        borderRadius: "var(--radius-md)",
        padding: "0.2rem",
        boxShadow: state.isFocused ? "var(--focus-ring)" : "none",
        "&:hover": { borderColor: "var(--rojo-700)" },
    }),
    menu: (base) => ({
        ...base,
        backgroundColor: "var(--input-bg)",
        border: "1px solid var(--input-border)",
        borderRadius: "var(--radius-md)",
        boxShadow: "var(--shadow-md)",
    }),
    menuPortal: (base) => ({ ...base, zIndex: 3000 }),
    option: (base, state) => ({
        ...base,
        backgroundColor: state.isFocused ? "rgba(198, 40, 40, 0.15)" : "transparent",
        color: "var(--texto)",
        cursor: "pointer",
    }),
    singleValue: (base) => ({ ...base, color: "var(--texto)" }),
    placeholder: (base) => ({ ...base, color: "var(--placeholder)" }),
    input: (base) => ({ ...base, color: "var(--texto)" }),
    dropdownIndicator: (base) => ({ ...base, color: "var(--texto-sec)" }),
    clearIndicator: (base) => ({ ...base, color: "var(--texto-sec)" }),
};