import { useNavigate } from "react-router-dom";
import { ArrowBigLeftDash } from 'lucide-react';

export function BotonVolver(){
    const navigate = useNavigate();

    return(
        <div className="volver">
            <div className="butnvolver">
                <button onClick={() => navigate(-1)}>
                    <ArrowBigLeftDash size={25}/>
                </button>
            </div>
        </div>
    )
}
