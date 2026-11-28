export function MensajeError({msg, errorCode}) {
    return (
        <div className='cargando'>
            <i className="bx bx-error"></i>
            <h5>{msg}</h5>
        </div>
    )
}
