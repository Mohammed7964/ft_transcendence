import { useParams, Link } from "react-router-dom";
import type { Property } from "./Properties";
import { useEffect, useState } from "react";
import { apiFetch } from "../../lib/api";

export const PropertyDetail = () => {
    const { id } = useParams();
    const [property, setProperty] = useState<Property | null>(null);
    const [loading, setLoading] = useState(true);
    const [error, setError] = useState(false);
    const [notFound, setNotfound] = useState(false);
    useEffect(() => {
    const load = async () => {
        try {
            const res = await apiFetch(`/properties/${id}`);
            if (res.status === 404 || res.status === 400)
            {
                setNotfound(true);
                setLoading(false)
                return;
            }
            if (!res.ok)
            {
                throw new Error("Failed to load properties");
            }
            const data = await res.json();
            setProperty(data)
        } catch {
            setError(true);
        }
        setLoading(false);
    };
    load();
    }, [id]);

    if (loading) return <p>Loading...</p>;
    if (notFound) return <p>This property isn't available</p>;
    if (error || !property) return <p>Couldn't load property</p>;
    return (
        <div className="p-8">
            <p className="text-sm text-slate-500">
                <Link to="/properties">Properties</Link>
            </p>
            <h1 className="text-3xl font-extrabold tracking-tight text-slate-900">{property.title}</h1>
        </div>
    );
}