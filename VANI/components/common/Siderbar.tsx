'use client'
import { useState } from 'react'
import { usePathname } from 'next/navigation'
import SidebarProps from './SidebarProps'
import { SidebarItem } from './SidebarProps'
import {
    MessageSquareWarning,
    CirclePlus,
    History,
    Users,
    Calendar,
    LayoutDashboard,
} from "lucide-react";
import { NewSessionModal } from './NewSessionModal';

const Sidebar = () => {
    const pathname = usePathname()
    const [isNewSessionOpen, setIsNewSessionOpen] = useState(false)

    return (
        <>
            <SidebarProps>
                <SidebarItem
                    icon={<LayoutDashboard size={20} />}
                    text="Dashboard"
                    href="/dashboard"
                    active={pathname.startsWith('/dashboard')}
                />
                <SidebarItem
                    icon={<CirclePlus size={20} />}
                    text="New Session"
                    onClick={() => setIsNewSessionOpen(true)}
                    active={isNewSessionOpen}
                />
                <SidebarItem
                    icon={<History size={20} />}
                    text="Sessions"
                    href="/my-sessions"
                    active={pathname.startsWith('/my-sessions')}
                />
                <SidebarItem
                    icon={<Users size={20} />}
                    text="Patients/Customers"
                    href="/sessions"
                    active={pathname.startsWith('/sessions')}
                />
                <SidebarItem
                    icon={<Calendar size={20} />}
                    text="Schedule Calls"
                    href="/callscheduling"
                    active={pathname.startsWith('/callscheduling')}
                />
                <SidebarItem
                    icon={<MessageSquareWarning size={20} />}
                    text="Alerts"
                    href="/alerts"
                    active={pathname.startsWith('/alerts')}
                />
            </SidebarProps>

            <NewSessionModal
                isOpen={isNewSessionOpen}
                onClose={() => setIsNewSessionOpen(false)}
            />
        </>
    )
}

export default Sidebar
